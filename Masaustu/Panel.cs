// Windows x64 desktop shell. No embedded server, direct input or keyboard
// hooks. Only the parent can supply the session URL via its anonymous pipe.
using System;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Reflection;
using System.Runtime.InteropServices;

[assembly: AssemblyTitle("Handestro Masaüstü")]
[assembly: AssemblyProduct("Handestro")]
[assembly: AssemblyVersion("15.0.4.0")]
[assembly: AssemblyFileVersion("15.0.4.0")]

internal sealed class PanelForm : Form {
    const string Origin = "http://127.0.0.1:5187/";
    readonly string address;
    readonly StreamReader input;
    readonly StreamWriter output;
    readonly NotifyIcon tray;
    readonly ContextMenuStrip menu = new ContextMenuStrip();
    readonly ToolStripMenuItem status;
    readonly WebView2 view = new WebView2();
    bool ready, closing, theatreFull;
    Rectangle beforeFull;
    FormWindowState beforeState;
    string state="off", lastNotice="";
    readonly System.Windows.Forms.Timer notice=new System.Windows.Forms.Timer();
    readonly System.Diagnostics.Stopwatch clock=System.Diagnostics.Stopwatch.StartNew();
    long notifiedAt=-10000, keyboardAt=-10000;
    FormWindowState lastWindow = FormWindowState.Normal;

    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr dpi);
    [STAThread]
    static void Main() {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try {
            using (var reader = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
            using (var writer = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true }) {
                string url = reader.ReadLine();
                if (url == null || !url.StartsWith(Origin+"#", StringComparison.Ordinal) ||
                    url.Length != Origin.Length+65 || !System.Text.RegularExpressions.Regex.IsMatch(url.Substring(Origin.Length+1),"^[0-9a-f]{64}$")) {
                    MessageBox.Show("Ana klasördeki Handestro.exe dosyasını aç.", "Handestro"); return;
                }
                using (var form = new PanelForm(url,reader,writer)) Application.Run(form);
            }
        } catch (Exception ex) {
            MessageBox.Show("Masaüstü paneli açılamadı. ZIP dosyasını tamamen çıkar ve WebView2 Runtime kurulumunu kontrol et.\n"+ex.GetType().Name,"Handestro");
        }
    }
    PanelForm(string url, StreamReader reader, StreamWriter writer) {
        address=url; input=reader; output=writer;
        Text="Handestro · 3B Sunumlar";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(245,247,244);
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(570,500);
        Rectangle area=Screen.PrimaryScreen.WorkingArea;
        float scale;
        using(var screen=Graphics.FromHwnd(IntPtr.Zero))scale=Math.Max(1f,screen.DpiX/96f);
        Size=new Size(Math.Min((int)(1210*scale), area.Width),Math.Min((int)(905*scale),area.Height));
        if(area.Width/scale<1230||area.Height/scale<760)WindowState=FormWindowState.Maximized;
        view.Dock=DockStyle.Fill;
        Controls.Add(view);
        status=new ToolStripMenuItem("Handestro hazırlanıyor") { Enabled=false };
        menu.Items.Add(status);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Paneli aç",null,(s,e)=>ShowPanel());
        menu.Items.Add("Ekran klavyesini aç",null,(s,e)=>OpenKeyboard());
        menu.Items.Add("Kontrolü hazırla",null,(s,e)=>Post("prepare"));
        menu.Items.Add("Duraklat  ·  F8",null,(s,e)=>{Send("pause");Post("pause");});
        menu.Items.Add("Kamerayı kapat",null,(s,e)=>{Send("pause");Post("camera-off");});
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Çıkış  ·  F10",null,(s,e)=>Close());
        tray=new NotifyIcon {Icon=Icon, Text="Handestro · Hazırlanıyor", ContextMenuStrip=menu, Visible=true};
        tray.MouseClick+=(s,e)=>{ if(e.Button==MouseButtons.Left)ShowPanel(); };
        notice.Tick+=(s,e)=>ShowStatus();
        Shown+=Start;
    }
    void Send(string cmd) {
        try {output.WriteLine(cmd);} catch (IOException) {if(!closing)Close();}
    }
    void Post(string cmd) {
        if (!ready || closing) return;
        try {view.CoreWebView2.PostWebMessageAsString(cmd);} catch {Close();}
    }
    void ShowPanel() {
        if(closing)return;
        Show(); WindowState=lastWindow; Activate(); view.Focus();
    }
    void HidePanel() {
        if(closing||!ready)return;
        if(state=="scene")Post("scene-hide");
        Hide();
        QueueStatus();
    }
    void TheatreFull(bool on) {
        if(closing || on==theatreFull)return;
        if(!Visible)ShowPanel();
        theatreFull=on;
        if(on){
            var screen=Screen.FromControl(this);
            beforeState=WindowState;
            beforeFull=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
            WindowState=FormWindowState.Normal;
            FormBorderStyle=FormBorderStyle.None;
            Bounds=screen.Bounds;
        }else{
            FormBorderStyle=FormBorderStyle.Sizable;
            WindowState=FormWindowState.Normal;
            Bounds=beforeFull;
            WindowState=beforeState;
        }
        view.Focus();
    }
    void OpenKeyboard() {
        if(closing||clock.ElapsedMilliseconds-keyboardAt<1200)return;
        keyboardAt=clock.ElapsedMilliseconds;
        try {
            // The x64 panel only opens the built-in keyboard. Neither its
            // executable, arguments nor working directory come from the page.
            string system=Environment.SystemDirectory;
            if(!Path.IsPathRooted(system))throw new DirectoryNotFoundException();
            var keyboard=new System.Diagnostics.ProcessStartInfo {
                FileName=Path.Combine(system,"osk.exe"), WorkingDirectory=system,
                UseShellExecute=true, Verb="open", ErrorDialog=false
            };
            System.Diagnostics.Process.Start(keyboard)?.Dispose();
        } catch(Exception) {
            tray.ShowBalloonTip(3500,"Ekran klavyesi açılamadı","Windows ayarlarında Erişilebilirlik → Klavye bölümünden açabilirsin.",ToolTipIcon.Warning);
        }
    }
    protected override void OnResize(EventArgs e) {
        base.OnResize(e);
        if(WindowState==FormWindowState.Minimized){
            if(ready)HidePanel();
        } else lastWindow=WindowState;
    }
    static bool IsLocal(string uri) {
        if(!Uri.TryCreate(uri, UriKind.Absolute,out var parsed))return false;
        return parsed.GetLeftPart(UriPartial.Path)==Origin && string.IsNullOrEmpty(parsed.Query);
    }
    static bool CanPrompt(string source, string request, CoreWebView2PermissionKind kind,
                          bool sessionReady) {
        if(!sessionReady || !IsLocal(source) || !IsLocal(request))return false;
        return kind==CoreWebView2PermissionKind.Camera;
    }
    static void DenyFramePermission(object sender, CoreWebView2PermissionRequestedEventArgs e) {
        // A sandboxed presentation has no access to camera, microphone or
        // other device permissions, even when the outer document has consent.
        e.State=CoreWebView2PermissionState.Deny;
        e.Handled=true;
    }
    async void Start(object sender,EventArgs ev) {
        // EOF closes the panel and camera even if the parent terminated unexpectedly.
        var thread=new Thread(()=>{
            try {while(input.ReadLine()!=null){}} catch {}
            try {BeginInvoke(new Action(Close));} catch (InvalidOperationException) {}
        }) {IsBackground=true};
        thread.Start();
        try {
            // Keep the previous WebView2 profile across upgrades.
            var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ElPilot","Masaustu");
            Directory.CreateDirectory(folder);
            var opt=new CoreWebView2EnvironmentOptions();
            opt.AdditionalBrowserArguments="--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-features=CalculateNativeWinOcclusion";
            var env=await CoreWebView2Environment.CreateAsync(null,folder,opt);
            if(closing)return;
            await view.EnsureCoreWebView2Async(env);
            if(closing)return;
            var core=view.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.IsWebMessageEnabled=true;
            core.Settings.AreHostObjectsAllowed=false;
            core.DocumentTitleChanged+=(s,e)=>{if(!closing&&IsLocal(core.Source))Text=core.DocumentTitle;};
            core.NavigationStarting+=(s,e)=>{if(!IsLocal(e.Uri))e.Cancel=true;};
            core.FrameNavigationStarting+=(s,e)=>{
                if(e.Uri!=Origin+"frame.html" && e.Uri!="about:blank")e.Cancel=true;
            };
            core.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            core.WindowCloseRequested+=(s,e)=>Close();
            core.FrameCreated+=(s,e)=>{
                e.Frame.PermissionRequested+=DenyFramePermission;
            };
            core.PermissionRequested+=(s,e)=>{
                // Only the camera can reach the WebView2 permission prompt.
                if(!CanPrompt(core.Source,e.Uri,e.PermissionKind,ready&&!closing)){
                    e.State=CoreWebView2PermissionState.Deny;
                    return;
                }
            };
            core.ProcessFailed+=(s,e)=>{
                if(closing)return;
                Send("pause");
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited||
                    e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited)Close();
            };
            core.WebMessageReceived+=(s,e)=>{
                if(closing||!ready||!IsLocal(e.Source)||!IsLocal(core.Source))return;
                string msg;
                try {msg=e.TryGetWebMessageAsString();}catch{return;}
                switch(msg) {
                    case "tray": HidePanel();break;
                    case "keyboard": if(Visible)OpenKeyboard();break;
                    case "open": ShowPanel();break;
                    case "exit": Close();break;
                    case "live": SetStatus(msg,"Masaüstü etkin · F8 duraklatır"); break;
                    case "slides": SetStatus(msg,"Sunum açık · F8 duraklatır"); break;
                    case "waiting": SetStatus(msg,"El bekleniyor");break;
                    case "standby": SetStatus(msg,"Beklemede · Kamera açık");break;
                    case "scene": SetStatus(msg,"3B sunum · Kamera açık");break;
                    case "scene-wait": SetStatus(msg,"3B beklemede · Kamera açık");break;
                    case "full-on": TheatreFull(true);break;
                    case "full-off": TheatreFull(false);break;
                    case "preview": SetStatus(msg,"Önizleme · Kontrol kapalı");break;
                    case "off": SetStatus(msg,"Kamera kapalı");break;
                }
            };
            ready=true;
            core.Navigate(address);
        } catch(Exception ex) {
            if(closing)return;
            Send("pause");
            MessageBox.Show("Handestro için Microsoft Edge WebView2 Runtime gerekiyor. ZIP'i tamamen çıkardığından emin ol.\n\nTarayıcı sürümü için Handestro.exe --browser komutunu çalıştır.\n"+ex.GetType().Name,"Handestro");
            Close();
        }
    }
    void SetStatus(string next,string label) {
        status.Text=label; tray.Text="Handestro · "+label;
        if(next==state)return;
        bool wasLive=state=="live"||state=="slides";
        state=next;
        if(!Visible||wasLive||next=="live"||next=="slides")QueueStatus();
    }
    void QueueStatus() {
        // Set the menu and icon immediately. Collapse consecutive changes
        // (e.g. pause + camera off, activation + hide) into one notification.
        notice.Stop();
        notice.Interval=(int)Math.Max(240L,1800L-(clock.ElapsedMilliseconds-notifiedAt));
        notice.Start();
    }
    void ShowStatus() {
        notice.Stop();
        if(closing||(lastNotice==state&&clock.ElapsedMilliseconds-notifiedAt<8000))return;
        string text;
        switch(state) {
            case "live": text="İşaret parmağın Windows imlecini yönetir. F8 duraklatır, F10 kapatır.";break;
            case "slides": text="Hareketler etkin sunuma gider. F8 duraklatır, F10 kapatır.";break;
            case "waiting": text="Elini gösterdiğinde kontrol başlar.";break;
            case "standby": text="El kontrolü beklemede. Sürdürmek için tek avucunu ortada 1,1 saniye tut.";break;
            case "scene": text="El kontrolü yalnızca sunumda çalışır.";break;
            case "scene-wait": text="Sunumda el kontrolü beklemede. Kamera açık.";break;
            case "preview": text="Windows kontrolü kapalı. Simgeye sağ tıkla ve “Kontrolü hazırla” seçeneğini kullan.";break;
            default: text="Kontrol kapalı. Panele dönmek için Handestro simgesine tıkla.";break;
        }
        tray.ShowBalloonTip(3000,tray.Text,text,ToolTipIcon.Info);
        notifiedAt=clock.ElapsedMilliseconds;
        lastNotice=state;
    }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        if(!closing){
            closing=true;
            notice.Stop(); notice.Dispose();
            Send("quit");
            tray.Visible=false;
            tray.Dispose(); menu.Dispose();
            view.Dispose();
        }
        base.OnFormClosing(e);
    }
}
