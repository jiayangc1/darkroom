// WebGL2 finishing: linear-light motion blur accumulation, bloom, radial blur, chromatic aberration, grain.
// The edit says which format it is; each format draws its own scene and this file finishes all of them.
const edit = await (await fetch(new URL('../job/edit.json', import.meta.url))).json();
const { init, draw, scene, glow, W, H, FPS, B, END } = await import(edit.format && edit.format !== 'phonk' ? './formats/index.js' : './engine.js');
const cv = document.getElementById('c'), gl = cv.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false });
gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend'); gl.getExtension('OES_texture_float_linear');
const VS = `#version 300 es
out vec2 u;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);u=p;gl_Position=vec4(p*2.-1.,0,1);}`;
const prog = (fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 u;out vec4 o;' + fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); } gl.linkProgram(p); const loc = {}; return { use(un) { gl.useProgram(p); let n = 0; for (const k in un) { const l = loc[k] ??= gl.getUniformLocation(p, k), v = un[k]; if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(l, n++); } else if (Array.isArray(v)) gl['uniform' + v.length + 'f'](l, ...v); else gl.uniform1f(l, v); } gl.drawArrays(gl.TRIANGLES, 0, 3); } }; };
const tex = (w, h, f) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (f) gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
const fbo = (w, h) => { const t = tex(w, h, gl.RGBA16F), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h }; };
const bind = (x) => { gl.bindFramebuffer(gl.FRAMEBUFFER, x?.f ?? null); gl.viewport(0, 0, x?.w ?? W, x?.h ?? H); };
const S = tex(), Gt = tex(), acc = fbo(W, H), lv = [2, 4, 8, 16, 32].map((k) => [fbo(Math.ceil(W / k), Math.ceil(H / k)), fbo(Math.ceil(W / k), Math.ceil(H / k))]);
const pAcc = prog(`uniform sampler2D s,g;uniform float w;void main(){vec2 v=vec2(u.x,1.-u.y);vec3 a=pow(texture(s,v).rgb,vec3(2.2)),b=pow(texture(g,v).rgb,vec3(1.7));o=vec4((a+b*1.35)*w,dot(b,vec3(.33))*w);}`);
const pBr = prog(`uniform sampler2D s;void main(){vec4 c=texture(s,u);float l=max(c.r,max(c.g,c.b));o=vec4(c.rgb*smoothstep(.55,1.5,l+c.a*1.2),1);}`);
const pBl = prog(`uniform sampler2D s;uniform vec2 d;void main(){vec3 c=texture(s,u).rgb*.227;c+=(texture(s,u+d*1.3846).rgb+texture(s,u-d*1.3846).rgb)*.316;c+=(texture(s,u+d*3.2308).rgb+texture(s,u-d*3.2308).rgb)*.0703;o=vec4(c,1);}`);
const pFin = prog(`uniform sampler2D s,a,b,c,d,e;uniform vec2 ctr;uniform vec3 fc;uniform float ca,zm,fl,sd,bm,gd;
vec3 S(vec2 p){return texture(s,p).rgb;}
vec3 smp(vec2 p,vec2 v){return vec3(S(p+v*ca).r,S(p).g,S(p-v*ca).b);}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+sd)*43758.5453);}
void main(){vec2 v=u-ctr;vec3 x=vec3(0);if(zm>.0015){float j=h(gl_FragCoord.xy);for(int i=0;i<16;i++)x+=smp(u-v*zm*(float(i)+j)/16.,v);x/=16.;}else x=smp(u,v);
x+=(texture(a,u).rgb*.20+texture(b,u).rgb*.20+texture(c,u).rgb*.17+texture(d,u).rgb*.13+texture(e,u).rgb*.10)*bm;
x+=fc*fl;x=mix(x,1.-exp(-x*1.25),smoothstep(.55,1.3,max(x.r,max(x.g,x.b)))*gd);
x=pow(max(x,0.),vec3(1./2.2));float l=dot(x,vec3(.3,.59,.11));x=mix(vec3(l),x,1.+.1*gd);x=mix(x,x*x*(3.-2.*x),.22*gd);x+=(h(gl_FragCoord.xy*.7)-.5)*.026*gd;o=vec4(x,1);}`);
const up = (t, c) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); };
window.renderFrame = (i, sub = 8) => {
  sub = edit.sub || sub;
  const t = i / FPS, sh = .62 / FPS; let fx;
  bind(acc); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  for (let k = 0; k < sub; k++) { const f = draw(Math.max(0, t + sh * ((k + .5) / sub - .5))); if (k === sub >> 1) fx = f; gl.activeTexture(gl.TEXTURE0); up(S, scene); up(Gt, glow); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); bind(acc); pAcc.use({ s: S, g: Gt, w: 1 / sub }); }
  gl.disable(gl.BLEND); let src = acc.t;
  lv.forEach(([a, b], n) => { bind(b); n ? pBl.use({ s: src, d: [0, 0] }) : pBr.use({ s: src }); for (let k = 0; k < 2; k++) { bind(a); pBl.use({ s: b.t, d: [1 / a.w, 0] }); bind(b); pBl.use({ s: a.t, d: [0, 1 / a.h] }); } src = b.t; });
  bind(null); pFin.use({ s: acc.t, a: lv[0][1].t, b: lv[1][1].t, c: lv[2][1].t, d: lv[3][1].t, e: lv[4][1].t, ctr: [fx.cx, 1 - fx.cy], fc: fx.fc.map((v) => v / 255), ca: fx.ca + .0012 * (fx.grade ?? 1), zm: fx.zoom, fl: fx.flash, sd: i % 97, bm: fx.bloom ?? 1, gd: fx.grade ?? 1 });
};
window.total = Math.round(END * B * FPS);
await init(); window.ready = true;
