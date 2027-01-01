/* Printer preview. Coordinates are millimetres. Models are generic primitives, not manufacturer CAD. */
(function () {
  "use strict";
  var FORMS = ["enclosed_corexy", "open_corexy", "bedslinger", "delta", "resin_msla", "cnc_router"];
  var modelPromise = null;
  function loadModel() {
    if (!modelPromise) modelPromise = fetch("/demo-models/screw-organizer-drawer-m3.stl").then(function (r) {
      if (!r.ok) throw new Error("model");
      return r.arrayBuffer();
    }).then(function (buf) {
      var dv = new DataView(buf), n = dv.getUint32(80, true);
      var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], tris = [];
      for (var i = 0; i < n; i++) {
        var t = [], o = 84 + i * 50 + 12;
        for (var k = 0; k < 3; k++) {
          var v = [dv.getFloat32(o + k * 12, true), dv.getFloat32(o + k * 12 + 4, true), dv.getFloat32(o + k * 12 + 8, true)];
          for (var a = 0; a < 3; a++) { min[a] = Math.min(min[a], v[a]); max[a] = Math.max(max[a], v[a]); }
          t.push(v);
        }
        tris.push(t);
      }
      var cx = (min[0] + max[0]) / 2, cy = (min[1] + max[1]) / 2;
      return {
        dims: max.map(function (v, i) { return v - min[i]; }),
        tris: tris.map(function (t) {
          var q = t.map(function (v) { return [v[0] - cx, v[2] - min[2], -(v[1] - cy)]; });
          var u = [q[1][0]-q[0][0], q[1][1]-q[0][1], q[1][2]-q[0][2]];
          var v = [q[2][0]-q[0][0], q[2][1]-q[0][1], q[2][2]-q[0][2]];
          var nx = u[1]*v[2]-u[2]*v[1], ny = u[2]*v[0]-u[0]*v[2], nz = u[0]*v[1]-u[1]*v[0];
          var len = Math.hypot(nx, ny, nz) || 1;
          var light = .48 + .52 * Math.abs((nx * .35 + ny * .82 + nz * .45) / len);
          var color = "rgb(" + Math.round(232*light) + "," + Math.round(132*light) + "," + Math.round(46*light) + ")";
          return { p: q, color: color };
        })
      };
    }).catch(function (e) { modelPromise = null; throw e; });
    return modelPromise;
  }

  var gpu = null, gpuTried = false;
  function initGpu() {
    if (gpuTried) return gpu;
    gpuTried = true;
    try {
      var c = document.createElement("canvas");
      var gl = c.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: true });
      if (!gl) return null;
      function shader(type, src) {
        var sh = gl.createShader(type);
        gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error("shader");
        return sh;
      }
      var vs = shader(gl.VERTEX_SHADER, [
        "attribute vec3 aPos; attribute vec3 aNorm;",
        "uniform vec4 uCam; uniform vec4 uView; uniform float uRadius;",
        "varying float vShade;",
        "void main(){",
        " vec3 p=aPos; vec3 n=aNorm;",
        " if(uView.w>0.5){p=vec3(p.z,p.y,-p.x);n=vec3(n.z,n.y,-n.x);}",
        " float cy=cos(uCam.x),sy=sin(uCam.x),cp=cos(uCam.y),sp=sin(uCam.y);",
        " float y=p.y-uCam.z;",
        " float rx=p.x*cy-p.z*sy,rz=p.x*sy+p.z*cy;",
        " float ry=y*cp-rz*sp,depth=y*sp+rz*cp;",
        " float w=uCam.w-depth;",
        " gl_Position=vec4(2.0*rx*uView.z/uView.x,2.0*ry*uView.z/uView.y-4.0*w/uView.y,-depth/uRadius*0.4*w,w);",
        " n=normalize(n);",
        " float d1=max(dot(n,normalize(vec3(0.55,0.72,0.42))),0.0);",
        " float d2=max(dot(n,normalize(vec3(-0.6,0.3,-0.7))),0.0)*0.35;",
        " vShade=0.34+d1*0.56+d2+(n.y*0.5+0.5)*0.14;",
        "}"
      ].join("\n"));
      var fs=shader(gl.FRAGMENT_SHADER,[
        "precision mediump float; varying float vShade;",
        "void main(){gl_FragColor=vec4(vec3(0.64,0.72,0.84)*vShade,1.0);}"
      ].join("\n"));
      var prog=gl.createProgram();
      gl.attachShader(prog,vs);gl.attachShader(prog,fs);gl.linkProgram(prog);
      if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw new Error("program");
      gl.useProgram(prog);
      c.addEventListener("webglcontextlost",function(){gpu=null;});
      gpu={canvas:c,gl:gl,prog:prog,loaded:null};
      return gpu;
    } catch(e) {gpu=null;return null;}
  }
  function drawGpu(model,canvas,w,h,yaw,pitch,lookY,dist,focal,radius,rotated) {
    var g=initGpu();
    if(!g)return null;
    var gl=g.gl,prog=g.prog;
    if(gl.isContextLost())return null;
    if(g.loaded!==model){
      var data=new Float32Array(model.tris.length*18),offset=0;
      model.tris.forEach(function(t){
        var a=t.p[0],b=t.p[1],c=t.p[2];
        var u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
        var n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
        var len=Math.hypot(n[0],n[1],n[2])||1;
        t.p.forEach(function(p){
          data[offset++]=p[0];data[offset++]=p[1];data[offset++]=p[2];
          data[offset++]=n[0]/len;data[offset++]=n[1]/len;data[offset++]=n[2]/len;
        });
      });
      gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
      var ap=gl.getAttribLocation(prog,"aPos"),an=gl.getAttribLocation(prog,"aNorm");
      gl.enableVertexAttribArray(ap);gl.vertexAttribPointer(ap,3,gl.FLOAT,false,24,0);
      gl.enableVertexAttribArray(an);gl.vertexAttribPointer(an,3,gl.FLOAT,false,24,12);
      g.loaded=model;
    }
    if(g.canvas.width!==canvas.width||g.canvas.height!==canvas.height){
      g.canvas.width=canvas.width;g.canvas.height=canvas.height;
    }
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
    gl.useProgram(prog);
    gl.uniform4f(gl.getUniformLocation(prog,"uCam"),yaw,pitch,lookY,dist);
    gl.uniform4f(gl.getUniformLocation(prog,"uView"),w,h,focal,rotated?1:0);
    gl.uniform1f(gl.getUniformLocation(prog,"uRadius"),radius);
    gl.drawArrays(gl.TRIANGLES,0,model.tris.length*3);
    return g.canvas;
  }

  function shade(hex, n, alpha) {
    var light = .42 + .58 * Math.max(0, n[0] * .35 + n[1] * .78 + n[2] * .4);
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    var rgb = Math.round(r * light) + "," + Math.round(g * light) + "," + Math.round(b * light);
    return alpha == null ? "rgb(" + rgb + ")" : "rgba(" + rgb + "," + alpha + ")";
  }
  function normal(pts) {
    var u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
    var v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
    var n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    var len = Math.hypot(n[0], n[1], n[2]) || 1;
    return [n[0] / len, n[1] / len, n[2] / len];
  }
  function addBox(faces, x0, y0, z0, x1, y1, z1, color, glass) {
    var p = [
      [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1],
      [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]
    ];
    var idx = [[0, 1, 2, 3], [4, 7, 6, 5], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    idx.forEach(function (f) {
      var pts = f.map(function (i) { return p[i]; });
      var nrm = normal(pts);
      faces.push({ p: pts, color: glass ? color : shade(color, nrm), glass: !!glass, hex: glass ? null : color, n: nrm });
    });
  }
  function addPrism(faces, cx, cz, radius, y0, y1, sides, color) {
    var ring0 = [], ring1 = [];
    for (var i = 0; i < sides; i++) {
      var a = (i / sides) * Math.PI * 2;
      ring0.push([cx + Math.cos(a) * radius, y0, cz + Math.sin(a) * radius]);
      ring1.push([cx + Math.cos(a) * radius, y1, cz + Math.sin(a) * radius]);
    }
    for (var s = 0; s < sides; s++) {
      var n = (s + 1) % sides;
      var side = [ring0[s], ring0[n], ring1[n], ring1[s]];
      var sideN = normal(side);
      faces.push({ p: side, color: shade(color, sideN), glass: false, hex: color, n: sideN });
    }
    faces.push({ p: ring1.slice(), color: shade(color, [0, 1, 0]), glass: false, hex: color, n: [0, 1, 0] });
    faces.push({ p: ring0.slice().reverse(), color: shade(color, [0, -1, 0]), glass: false, hex: color, n: [0, -1, 0] });
  }

  function buildModel(printer) {
    var form = printer && printer.form_factor;
    if (FORMS.indexOf(form) < 0) throw new Error("form_factor");
    var b = printer.build;
    var W = 220, D = 220, H = 220;
    if (Array.isArray(b) && b.length === 3 && b.every(function (v) { return Number(v) > 0; })) {
      W = Number(b[0]); D = Number(b[1]); H = Number(b[2]);
    }
    var faces = [];
    var hx = W / 2, hz = D / 2;
    var frame = "#8B95A8", dark = "#3D4658", bed = "#C5CEDB", accent = "#6E7C93";
    var glass = "rgba(120, 168, 196, 0.10)";
    var uv = "rgba(196, 92, 48, 0.14)";
    if (printer.idle) {
      frame = "#9BB0CD";
      dark = "#F6821F";
      bed = "#F6A05A";
      accent = "#7E93B0";
      glass = "rgba(163, 184, 214, 0.28)";
      uv = "rgba(163, 184, 214, 0.22)";
    }
    if (form === "enclosed_corexy" || form === "open_corexy") {
      var m = Math.max(18, Math.min(W, D) * 0.12);
      var baseH = Math.max(16, H * 0.08);
      addBox(faces, -hx - m, -baseH, -hz - m, hx + m, 0, hz + m, dark);
      addBox(faces, -hx - 4, 0, -hz - 4, hx + 4, Math.max(6, H * 0.03), hz + 4, bed);
      var post = Math.max(8, m * 0.45);
      var top = H + m * 0.7;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) {
        var x = c[0] * (hx + m - post / 2), z = c[1] * (hz + m - post / 2);
        addBox(faces, x - post / 2, 0, z - post / 2, x + post / 2, top, z + post / 2, frame);
      });
      addBox(faces, -hx - m, top, -hz - m, hx + m, top + post, hz + m, frame);
      addBox(faces, -hx * 0.72, H * 0.62, -6, hx * 0.72, H * 0.62 + 8, 6, accent);
      addBox(faces, -14, H * 0.5, -12, 14, H * 0.66, 12, dark);
      if (form === "enclosed_corexy") {
        addBox(faces, -hx - m + 2, 2, hz + m - 3, hx + m - 2, top - 2, hz + m, glass, true);
        addBox(faces, -hx - m, 2, -hz - m, -hx - m + 3, top - 2, hz + m, glass, true);
        addBox(faces, hx + m - 3, 2, -hz - m, hx + m, top - 2, hz + m, glass, true);
        addBox(faces, -hx - m, top + post, -hz - m, hx + m, top + post + 4, hz + m, glass, true);
      }
      if (printer.ams_top) {
        var aw = Math.min(W * 0.72, 220), ah = Math.max(36, H * 0.16);
        addBox(faces, -aw / 2, top + post + 4, -hz * 0.35, aw / 2, top + post + 4 + ah, hz * 0.55, printer.idle ? frame : "#5C677A");
      }
    } else if (form === "bedslinger") {
      var bh = Math.max(18, H * 0.08);
      addBox(faces, -hx - 28, -bh, -hz - 36, hx + 28, 0, hz + 48, dark);
      addBox(faces, -hx, 0, -hz, hx, 8, hz, bed);
      var col = Math.max(10, W * 0.045);
      var arch = H + 28;
      addBox(faces, -hx - 22, 0, -col / 2, -hx - 22 + col, arch, col / 2, frame);
      addBox(faces, hx + 22 - col, 0, -col / 2, hx + 22, arch, col / 2, frame);
      addBox(faces, -hx - 22, arch - col, -col / 2, hx + 22, arch, col / 2, frame);
      addBox(faces, -hx * 0.2, H * 0.42, -10, hx * 0.15, H * 0.42 + 16, 14, dark);
      addBox(faces, -8, arch, -8, 8, arch + 36, 8, accent);
      addPrism(faces, 0, 0, 16, arch + 28, arch + 52, 10, "#D7B48A");
    } else if (form === "delta") {
      var rad = Math.max(W, D) / 2;
      addPrism(faces, 0, 0, rad + 16, -18, 0, 16, dark);
      addPrism(faces, 0, 0, rad, 0, 6, 16, bed);
      var towerH = H + 40;
      for (var t = 0; t < 3; t++) {
        var ang = -Math.PI / 2 + t * (Math.PI * 2 / 3);
        addPrism(faces, Math.cos(ang) * (rad + 22), Math.sin(ang) * (rad + 22), 8, 0, towerH, 8, frame);
      }
      addPrism(faces, 0, 0, rad + 30, towerH, towerH + 10, 12, frame);
      addBox(faces, -12, H * 0.55, -12, 12, H * 0.55 + 18, 12, dark);
    } else if (form === "resin_msla") {
      addBox(faces, -hx - 22, -28, -hz - 18, hx + 22, 0, hz + 28, dark);
      addBox(faces, -hx - 8, 0, -hz - 6, hx + 8, 10, hz + 6, printer.idle ? bed : "#7E8B78");
      addBox(faces,  -10, 10, -hz - 8, 10, H + 24, -hz + 8, frame);
      addBox(faces, -hx * 0.7, H * 0.78, -hz * 0.45, hx * 0.7, H * 0.78 + 6, hz * 0.45, bed);
      addBox(faces, -hx - 16, 8, -hz - 12, hx + 16, H + 36, hz + 18, uv, true);
    } else if (form === "cnc_router") {
      addBox(faces, -hx - 20, -16, -hz - 16, hx + 20, 0, hz + 16, dark);
      addBox(faces, -hx, 0, -hz, hx, 8, hz, "#A89070");
      addBox(faces, -hx - 16, 0, -10, -hx - 4, H * 0.7, 10, frame);
      addBox(faces, hx + 4, 0, -10, hx + 16, H * 0.7, 10, frame);
      addBox(faces, -hx - 16, H * 0.62, -12, hx + 16, H * 0.72, 12, frame);
      addPrism(faces, 0, 0, 10, H * 0.28, H * 0.62, 8, accent);
    }
    var ys = faces.reduce(function (acc, f) {
      f.p.forEach(function (p) { acc[0] = Math.min(acc[0], p[1]); acc[1] = Math.max(acc[1], p[1]); });
      return acc;
    }, [0, H]);
    return { form_factor: form, build: [W, D, H], faces: faces, y0: ys[0], y1: ys[1], platformY: form === "resin_msla" ? H * 0.78 : 0 };
  }

  var SAMPLE = [182.8, 119, 31.2];
  function fitScale(dims, build) {
    var w = Number(dims[0]), d = Number(dims[1]), h = Number(dims[2]);
    var W = Number(build[0]), D = Number(build[1]), H = Number(build[2]);
    function scaleFor(a, b) {
      return Math.min(1, (W * 0.92) / a, (D * 0.92) / b, (H * 0.92) / h);
    }
    var direct = scaleFor(w, d);
    var turned = scaleFor(d, w);
    return Math.max(direct, turned);
  }
  function orientSample(model, build, resin, platformY) {
    var scale = fitScale(model.dims, build);
    var turned = false;
    var W = Number(build[0]), D = Number(build[1]);
    if (!(model.dims[0] * scale <= W && model.dims[1] * scale <= D) && model.dims[1] * scale <= W && model.dims[0] * scale <= D) turned = true;
    var tris = model.tris.map(function (t) {
      return {
        color: t.color,
        p: t.p.map(function (p) {
          var x = (turned ? p[2] : p[0]) * scale;
          var y = p[1] * scale;
          var z = (turned ? -p[0] : p[2]) * scale;
          if (resin) y = platformY - y;
          return [x, y, z];
        })
      };
    });
    return { dims: model.dims.map(function (v) { return v * scale; }), tris: tris, scale: scale, turned: turned, resin: !!resin };
  }

  function create(canvas, printer) {
    var ctx = canvas.getContext("2d");
    var b = printer.build;
    var hasBuild = Array.isArray(b) && b.length === 3 && b.every(function (v) { return Number(v) > 0; });
    if (!ctx || !hasBuild) {
      canvas.setAttribute("aria-label", "Build volume not listed for this printer");
      return null;
    }
    var W = Number(b[0]), D = Number(b[1]), H = Number(b[2]);
    var machine = null;
    try { machine = buildModel(printer); } catch (e) { machine = null; }
    var model = null, rotated = false;
    var idle = !!printer.idle;
    var resin = printer.kind === "resin" || printer.form_factor === "resin_msla";
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var yaw = .62, pitch = .46, drag = null, last = 0, started = 0, seen = false;
    var hx = W/2, hz = D/2;
    var lookY = machine ? (machine.y0 + machine.y1) / 2 : H / 2;
    var spanY = machine ? (machine.y1 - machine.y0) : H;
    canvas._pvGen = (canvas._pvGen || 0) + 1;
    var gen = canvas._pvGen;

    canvas.style.touchAction = "pan-y";
    if (canvas._pvYaw == null) canvas._pvYaw = yaw;
    if (canvas._pvPitch == null) canvas._pvPitch = pitch;
    if (!canvas.dataset.pvBound) {
    canvas.dataset.pvBound = "1";
    canvas.addEventListener("pointerdown", function (e) {
      canvas._pvDrag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!canvas._pvDrag) return;
      canvas._pvYaw = (canvas._pvYaw == null ? .62 : canvas._pvYaw) + (e.clientX - canvas._pvDrag.x) * .01;
      if (e.pointerType !== "touch") canvas._pvPitch = Math.max(.18, Math.min(1.05, (canvas._pvPitch == null ? .46 : canvas._pvPitch) + (e.clientY - canvas._pvDrag.y) * .008));
      canvas._pvDrag.x = e.clientX; canvas._pvDrag.y = e.clientY;
    });
    function end() { canvas._pvDrag = null; }
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        canvas._pvYaw = (canvas._pvYaw == null ? .62 : canvas._pvYaw) + (e.key === "ArrowLeft" ? -.15 : .15);
      }
    });
    } else {
      yaw = canvas._pvYaw || yaw;
      pitch = canvas._pvPitch || pitch;
    }

    if (!idle) loadModel().then(function (m) {
      model = orientSample(m, [W, D, H], resin, machine && machine.platformY ? machine.platformY : H * 0.78);
      canvas.dataset.part = model.dims.map(Math.round).join("x");
      canvas.dataset.sampleScale = String(Math.round(model.scale * 1000) / 1000);
      canvas.dataset.hanging = resin ? "1" : "0";
    }).catch(function () {});

    function draw(now) {
      if (canvas._pvGen !== gen) return;
      if (canvas.isConnected) seen = true;
      else if (seen) return;
      requestAnimationFrame(draw);
      if (!canvas.isConnected) return;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (!started) started = now;
      var dt = last ? Math.min(80, now-last) : 16;
      if (last && now-last < 30 && !canvas._pvDrag) return;
      last = now;
      yaw = canvas._pvYaw == null ? yaw : canvas._pvYaw;
      pitch = canvas._pvPitch == null ? pitch : canvas._pvPitch;
      if (!reduced && !canvas._pvDrag) yaw += dt * .00018;
      canvas._pvYaw = yaw;
      canvas._pvPitch = pitch;
      var appear = reduced ? 1 : Math.min(1, (now - started) / 420);

      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = rect.width, h = rect.height;
      if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
        canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      var light = document.documentElement.getAttribute("data-theme") === "light";
      ctx.fillStyle = idle ? (light ? "#FFFFFF" : "#0F121D") : "#0F121D";
      ctx.fillRect(0,0,w,h);
      if (idle) {
        ctx.fillStyle = light ? "rgba(15,18,29,.08)" : "rgba(0,0,0,.28)";
        ctx.beginPath();
        ctx.ellipse(w/2, h*0.78, Math.min(w,h)*0.28, 10, 0, 0, Math.PI*2);
        ctx.fill();
      }

      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var radius = Math.hypot(W * 1.35, D * 1.45, spanY) / 2;
      var dist = radius * 4.2;
      var focal = Math.min(w * .98, h * 1.02);
      var available = Math.max(40, Math.min(w - 64, h - 44));
      focal = available / (2 * radius / dist * 0.94);
      function proj(p) {
        var x=p[0], y=p[1]-lookY, z=p[2];
        var rx=x*cy-z*sy, rz=x*sy+z*cy;
        var ry=y*cp-rz*sp, depth=y*sp+rz*cp;
        var f=focal/(dist-depth);
        return [w/2+rx*f, h/2+2-ry*f, depth];
      }
      function line(a,c,color,width) {
        var p=proj(a), q=proj(c);
        ctx.beginPath(); ctx.moveTo(p[0],p[1]); ctx.lineTo(q[0],q[1]);
        ctx.strokeStyle=color; ctx.lineWidth=width||1;
        ctx.stroke();
      }
      function polygon(points,fill) {
        ctx.beginPath();
        points.forEach(function(p,i){var q=proj(p); if(i)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);});
        ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
      }

      ctx.save();
      ctx.globalAlpha = appear;
      if (machine) {
        var solid = [], glassFaces = [];
        machine.faces.forEach(function (face) {
          var z = 0;
          face.p.forEach(function (p) { z += proj(p)[2]; });
          var item = { face: face, z: z / face.p.length };
          (face.glass ? glassFaces : solid).push(item);
        });
        solid.sort(function (a, c) { return a.z - c.z; });
        solid.forEach(function (item) {
          var face = item.face;
          var fill = face.color;
          if (idle && face.hex && face.n) {
            var orange = face.hex === "#F6821F" || face.hex === "#F6A05A";
            var body = light ? "#607491" : "#9BB0CD";
            if (face.hex === "#7E93B0" || face.hex === "#6E7C93") body = light ? "#7A8BA3" : "#8AA0BE";
            fill = orange ? shade(face.hex, face.n) : shade(body, face.n, 0.78);
          }
          polygon(face.p, fill);
        });
      } else {
        var fw=hx*1.12, fd=hz*1.12;
        polygon([[-fw,0,-fd],[fw,0,-fd],[fw,0,fd],[-fw,0,fd]],"rgba(246,130,31,.045)");
      }

      var bottom=[[-hx,0,-hz],[hx,0,-hz],[hx,0,hz],[-hx,0,hz]];
      var top=bottom.map(function(p){return [p[0],H,p[2]];});
      var edges=[];
      for(var e=0;e<4;e++){
        edges.push([bottom[e],bottom[(e+1)%4]]);
        edges.push([top[e],top[(e+1)%4]]);
        edges.push([bottom[e],top[e]]);
      }
      if(model){
        var rendered=drawGpu(model,canvas,w,h,yaw,pitch,lookY,dist,focal,radius,false);
        if(rendered)ctx.drawImage(rendered,0,0,w,h);
        else {
          var partFaces=[];
          for(var t=0;t<model.tris.length;t++){
            var tr=model.tris[t], q=[];
            for(var k=0;k<3;k++){
              var p=tr.p[k];
              q.push(proj(p));
            }
            partFaces.push({q:q,z:(q[0][2]+q[1][2]+q[2][2])/3,color:tr.color});
          }
          partFaces.sort(function(a,c){return a.z-c.z;});
          for(var n=0;n<partFaces.length;n++){
            var item=partFaces[n], v=item.q;
            ctx.beginPath();ctx.moveTo(v[0][0],v[0][1]);ctx.lineTo(v[1][0],v[1][1]);ctx.lineTo(v[2][0],v[2][1]);ctx.closePath();
            ctx.fillStyle=item.color;ctx.fill();
          }
        }
      }

      if (machine) {
        var glassFaces = machine.faces.filter(function (f) { return f.glass; }).map(function (face) {
          var z = 0;
          face.p.forEach(function (p) { z += proj(p)[2]; });
          return { face: face, z: z / face.p.length };
        }).sort(function (a, c) { return a.z - c.z; });
        glassFaces.forEach(function (item) { polygon(item.face.p, item.face.color); });
      }
      // Draw the build volume after the translucent panels so the orange edges stay visible.
      if (!idle) edges.forEach(function(ed){line(ed[0],ed[1],"rgba(246,130,31,.95)",1.8);});
      ctx.restore();

      var frontX=proj([0,0,hz])[2] >= proj([0,0,-hz])[2] ? hz : -hz;
      var frontZ=proj([hx,0,0])[2] >= proj([-hx,0,0])[2] ? hx : -hx;
      var widthEdge=[[-hx,0,frontX],[hx,0,frontX]];
      var depthEdge=[[frontZ,0,-hz],[frontZ,0,hz]];
      ctx.font='600 '+(w<380?11:12)+'px system-ui, sans-serif';
      ctx.textAlign="center";ctx.textBaseline="middle";
      function label(text,a,c,vertical){
        var p=proj(a),q=proj(c),mx=(p[0]+q[0])/2,my=(p[1]+q[1])/2;
        var dx=mx-w/2,dy=my-h/2,len=Math.hypot(dx,dy)||1;
        var tw=ctx.measureText(text).width+12;
        mx += dx/len*(vertical?24:24);
        my += dy/len*(vertical?8:18);
        mx=Math.max(tw/2+4,Math.min(w-tw/2-4,mx));
        my=Math.max(34,Math.min(h-12,my));
        ctx.fillStyle="rgba(11,14,23,.88)";
        ctx.beginPath();
        if(ctx.roundRect)ctx.roundRect(mx-tw/2,my-10,tw,20,5);else ctx.rect(mx-tw/2,my-10,tw,20);
        ctx.fill();
        ctx.fillStyle="#F8FAFC";ctx.fillText(text,mx,my);
      }
      if (!idle) {
        label(W+" mm",widthEdge[0],widthEdge[1],false);
        label(D+" mm",depthEdge[0],depthEdge[1],false);
        var leftIndex=0, minLeft=Infinity;
        bottom.forEach(function(p,i){var x=proj(p)[0];if(x<minLeft){minLeft=x;leftIndex=i;}});
        label(H+" mm",bottom[leftIndex],top[leftIndex],true);
      }
    }
    requestAnimationFrame(draw);
    return { build: [W,D,H], form_factor: machine ? machine.form_factor : null };
  }

  var IDLE = { form_factor: "enclosed_corexy", build: [256, 256, 256], kind: "fdm", idle: true, ams_top: true };
  function createIdle(canvas) {
    create(canvas, IDLE);
    return { stop: function () {} };
  }
  window.EmitRunPrinterVolume={create:create,createIdle:createIdle,buildModel:buildModel,fitScale:fitScale,sample:SAMPLE.slice(),forms:FORMS.slice()};
})();
