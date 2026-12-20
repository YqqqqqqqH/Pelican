/* 临时：导出 ANGLE 翻译后的 HLSL（用完删除） */
setTimeout(() => {
  const ext = gl.getExtension('WEBGL_debug_shaders'); if (!ext) { console.log('HLSL|NOEXT'); return; }
  for (const s of SHOTS) { if (!s.P) continue; const src = ext.getTranslatedShaderSource(s.P.fs) || ''; const n = Math.ceil(src.length / 1800); for (let i = 0; i < n; i++) console.log('HLSL|' + s.id + '|' + i + '|' + btoa(unescape(encodeURIComponent(src.slice(i * 1800, i * 1800 + 1800))))); }
  console.log('HLSL|DONE');
}, 1500);
