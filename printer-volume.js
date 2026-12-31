/* Printer build-volume scene. Coordinates are millimetres. */
(function () {
  "use strict";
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
  function drawGpu(model,canvas,w,h,yaw,pitch,H,dist,focal,radius,rotated) {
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
    gl.uniform4f(gl.getUniformLocation(prog,"uCam"),yaw,pitch,H/2,dist);
    gl.uniform4f(gl.getUniformLocation(prog,"uView"),w,h,focal,rotated?1:0);
    gl.uniform1f(gl.getUniformLocation(prog,"uRadius"),radius);
    gl.drawArrays(gl.TRIANGLES,0,model.tris.length*3);
    return g.canvas;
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
    var model = null, rotated = false;
    function fits(w, d) { return w <= W && d <= D && (!model || model.dims[2] <= H); }
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var yaw = .62, pitch = .46, drag = null, last = 0, started = 0, seen = false;
    var hx = W/2, hz = D/2;

    canvas.style.touchAction = "pan-y";
    canvas.addEventListener("pointerdown", function (e) {
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", function (e) {
      if (!drag) return;
      yaw += (e.clientX - drag.x) * .01;
      if (e.pointerType !== "touch") pitch = Math.max(.18, Math.min(1.05, pitch + (e.clientY - drag.y) * .008));
      drag.x = e.clientX; drag.y = e.clientY;
    });
    function end() { drag = null; }
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        yaw += e.key === "ArrowLeft" ? -.15 : .15;
      }
    });

    loadModel().then(function (m) {
      model = m;
      if (!fits(m.dims[0], m.dims[1]) && fits(m.dims[1], m.dims[0])) rotated = true;
      if (!fits(m.dims[0], m.dims[1]) && !rotated) {
        canvas.dataset.part = "too-large";
      } else canvas.dataset.part = m.dims.map(Math.round).join("x");
    }).catch(function () {});

    function draw(now) {
      if (canvas.isConnected) seen = true;
      else if (seen) return;
      requestAnimationFrame(draw);
      if (!canvas.isConnected) return;
      var rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (!started) started = now;
      var dt = last ? Math.min(80, now-last) : 16;
      if (last && now-last < 30 && !drag) return;
      last = now;
      if (!reduced && !drag) yaw += dt * .00018;

      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = rect.width, h = rect.height;
      if (canvas.width !== Math.round(w*dpr) || canvas.height !== Math.round(h*dpr)) {
        canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.fillStyle = "#0F121D";
      ctx.fillRect(0,0,w,h);

      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      var radius = Math.hypot(W, D, H) / 2;
      var dist = radius * 4.2;
      var focal = Math.min(w * .98, h * 1.02);
      // Stable framing across rotation: reserve room for the dimension labels.
      var available = Math.max(40, Math.min(w - 64, h - 44));
      focal = available / (2 * radius / dist * 0.94);
      function proj(p) {
        var x=p[0], y=p[1]-H/2, z=p[2];
        var rx=x*cy-z*sy, rz=x*sy+z*cy;
        var ry=y*cp-rz*sp, depth=y*sp+rz*cp;
        var f=focal/(dist-depth);
        return [w/2+rx*f, h/2+2-ry*f, depth];
      }
      function line(a,c,color,width,glow) {
        var p=proj(a), q=proj(c);
        ctx.beginPath(); ctx.moveTo(p[0],p[1]); ctx.lineTo(q[0],q[1]);
        ctx.strokeStyle=color; ctx.lineWidth=width||1;
        ctx.shadowColor=glow ? "rgba(246,130,31,.85)" : "transparent";
        ctx.shadowBlur=glow || 0;
        ctx.stroke(); ctx.shadowBlur=0;
      }
      function polygon(points,fill) {
        ctx.beginPath();
        points.forEach(function(p,i){var q=proj(p); if(i)ctx.lineTo(q[0],q[1]);else ctx.moveTo(q[0],q[1]);});
        ctx.closePath(); ctx.fillStyle=fill; ctx.fill();
      }

      var fw=hx*1.12, fd=hz*1.12;
      polygon([[-fw,0,-fd],[fw,0,-fd],[fw,0,fd],[-fw,0,fd]],"rgba(246,130,31,.045)");
      for(var i=0;i<=10;i++){
        var x=-fw+2*fw*i/10, z=-fd+2*fd*i/10;
        line([x,0,-fd],[x,0,fd],"rgba(246,130,31,.40)",.8);
        line([-fw,0,z],[fw,0,z],"rgba(246,130,31,.40)",.8);
      }
      var bottom=[[-hx,0,-hz],[hx,0,-hz],[hx,0,hz],[-hx,0,hz]];
      var top=bottom.map(function(p){return [p[0],H,p[2]];});

      // Back faces and edges first, then the part, then the front edges.
      var edges=[];
      for(var e=0;e<4;e++){
        edges.push([bottom[e],bottom[(e+1)%4]]);
        edges.push([top[e],top[(e+1)%4]]);
        edges.push([bottom[e],top[e]]);
      }
      function depth(a,c){return (proj(a)[2]+proj(c)[2])/2;}
      edges.sort(function(a,c){return depth(a[0],a[1])-depth(c[0],c[1]);});
      edges.slice(0,5).forEach(function(ed){line(ed[0],ed[1],"rgba(246,130,31,.48)",1,4);});
      polygon(top,"rgba(246,130,31,.045)");
      for(var f=0;f<4;f++){
        var face=[bottom[f],bottom[(f+1)%4],top[(f+1)%4],top[f]];
        polygon(face,"rgba(246,130,31,.035)");
      }

      if(model && canvas.dataset.part!=="too-large"){
        var rendered=drawGpu(model,canvas,w,h,yaw,pitch,H,dist,focal,radius,rotated);
        if(rendered)ctx.drawImage(rendered,0,0,w,h);
        else {
        var faces=[];
        for(var t=0;t<model.tris.length;t++){
          var tr=model.tris[t], q=[];
          for(var k=0;k<3;k++){
            var p=tr.p[k];
            q.push(proj(rotated ? [p[2],p[1],-p[0]] : p));
          }
          faces.push({q:q,z:(q[0][2]+q[1][2]+q[2][2])/3,color:tr.color});
        }
        faces.sort(function(a,c){return a.z-c.z;});
        ctx.lineWidth=.5;
        for(var n=0;n<faces.length;n++){
          var item=faces[n], v=item.q;
          ctx.beginPath();ctx.moveTo(v[0][0],v[0][1]);ctx.lineTo(v[1][0],v[1][1]);ctx.lineTo(v[2][0],v[2][1]);ctx.closePath();
          ctx.fillStyle=item.color;ctx.fill();
        }
      }
      }

      var sweep=(now-started)/1500;
      if(!reduced && sweep>=0 && sweep<=1){
        var y=H*sweep;
        var plane=[[-hx,y,-hz],[hx,y,-hz],[hx,y,hz],[-hx,y,hz]];
        var alpha=Math.sin(Math.PI*sweep);
        polygon(plane,"rgba(246,130,31,"+(.16*alpha)+")");
        for(var s=0;s<4;s++)line(plane[s],plane[(s+1)%4],"rgba(255,190,120,"+(.8*alpha)+")",1.5,8);
      }
      edges.slice(5).forEach(function(ed){line(ed[0],ed[1],"rgba(255,158,76,.95)",1.5,7);});

      // Label the two front bottom edges and one outer vertical edge.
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
      label(W+" mm",widthEdge[0],widthEdge[1],false);
      label(D+" mm",depthEdge[0],depthEdge[1],false);
      var leftIndex=0, minLeft=Infinity;
      bottom.forEach(function(p,i){var x=proj(p)[0];if(x<minLeft){minLeft=x;leftIndex=i;}});
      label(H+" mm",bottom[leftIndex],top[leftIndex],true);
    }
    requestAnimationFrame(draw);
    return { build: [W,D,H] };
  }
  window.EmitRunPrinterVolume={create:create};
})();
