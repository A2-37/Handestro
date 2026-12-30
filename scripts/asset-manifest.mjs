// Shared pinned checksums for the model and renderer installers.
export const modelHashes={
 hand_landmarker:'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
 pose_landmarker_lite:'59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'
}

export const readerPackages = [
  {
    name:'pdfjs-dist', version:'6.5.438', to:'pdf',
    sha512:'be0f0fc35c7e0052b2e00303be1b9697970e615f1debdf14a0400da0516173bf61a970e7650aa7397a31c371c6f74ed61ce8352583af2e13fbe7a6e875d171a4',
    files:['LICENSE','build/pdf.min.mjs','build/pdf.worker.min.mjs','cmaps','standard_fonts','wasm','iccs'],
  },
  {
    name:'pptx-wasm', version:'1.0.0', to:'pptx',
    sha512:'1b47905bf26d2ecea270ef2ed96e6df52dfdbdcdc8c1ea184f71726fd1dfeb8602dd5ffb3382cb58ead8f1de324456a45360fd2bb996ac5487fe92f37bce5b1f',
    files:['LICENSE','dist/index.js','dist/presentation-CSJK6uS3.js','dist/pptx.js','dist/pptx_bg.wasm'],
  },
];
