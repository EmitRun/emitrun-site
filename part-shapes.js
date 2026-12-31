/* Lightweight procedural stand-ins. These are shape previews, not printable models. */
(function () {
  "use strict";
  var types = {
    comb: { words: ["comb","brush"], color: [.92,.72,.40] },
    hinge: { words: ["hinge","hinges","pivot"], color: [.70,.75,.82] },
    gear: { words: ["gear","gears","cog","wheel","wheels","roller","pulley","sprocket"], color: [.91,.65,.27] },
    knob: { words: ["knob","knobs","doorknob","doorknobs","dial","button","handle"], color: [.96,.52,.17] },
    clip: { words: ["clip","clips","clamp","hook","latch","retainer","cable","cord"], color: [.30,.72,.68] },
    bracket: { words: ["bracket","brackets","mount","support","corner","shelf"], color: [.58,.68,.82] },
    cap: { words: ["cap","caps","cover","lid","battery","plug","stopper"], color: [.82,.85,.90] },
    housing: { words: ["housing","case","casing","enclosure","shell","box","organizer","drawer","holder","tray"], color: [.48,.61,.80] }
  };
  function typeOf(m) {
    m = m || {};
    var sources = [String(m.title || ""), String(m.slug || ""), String(m.category || ""), Array.isArray(m.keywords) ? m.keywords.join(" ") : String(m.keywords || "")];
    for (var s = 0; s < sources.length; s++) {
      var words = sources[s].toLowerCase().split(/[^a-z0-9]+/);
      for (var type in types) {
        if (types[type].words.some(function (w) { return words.indexOf(w) >= 0; })) return type;
      }
      // Compound names such as cabinet-doorknob are covered above; also allow obvious suffixes.
      for (var i = 0; i < words.length; i++) {
        if (/knob$/.test(words[i])) return "knob";
        if (/clip$/.test(words[i])) return "clip";
      }
    }
    return "generic";
  }

  function create(type) {
    var tris = [];
    function tri(a,b,c) { tris.push([a,b,c]); }
    function quad(a,b,c,d) { tri(a,b,c); tri(a,c,d); }
    function box(x,y,z,w,d,h) {
      var a=x-w/2,b=x+w/2,c=y-d/2,e=y+d/2,f=z+h;
      var p=[[a,c,z],[b,c,z],[b,e,z],[a,e,z],[a,c,f],[b,c,f],[b,e,f],[a,e,f]];
      [[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]].forEach(function(q){quad(p[q[0]],p[q[1]],p[q[2]],p[q[3]]);});
    }
    function lathe(profile,n,transform) {
      n=n||16;
      function pt(r,z,i) {
        var a=i/n*Math.PI*2,p=[r*Math.cos(a),r*Math.sin(a),z];
        return transform?transform(p):p;
      }
      for(var j=0;j<profile.length-1;j++)for(var i=0;i<n;i++){
        var a=profile[j],b=profile[j+1];
        quad(pt(a[0],a[1],i),pt(a[0],a[1],i+1),pt(b[0],b[1],i+1),pt(b[0],b[1],i));
      }
    }
    function cylinder(x,y,z,r,h,n) {
      lathe([[0,z],[r,z],[r,z+h],[0,z+h]],n,function(p){return [p[0]+x,p[1]+y,p[2]];});
    }

    if(type==="knob"){
      lathe([[0,0],[24,0],[25,5],[18,9],[12,14],[12,25],[20,31],[30,37],[33,53],[29,60],[0,60]],20);
      for(var k=0;k<12;k++){
        var a=k/12*Math.PI*2;
        var cx=Math.cos(a)*32,cy=Math.sin(a)*32;
        cylinder(cx,cy,40,2.6,13,6);
      }
    } else if(type==="clip"){
      var steps=18,start=.32,end=Math.PI*2-start;
      function cp(r,a,y){return [r*Math.cos(a),y,34+r*Math.sin(a)];}
      for(var i=0;i<steps;i++){
        var a0=start+(end-start)*i/steps,a1=start+(end-start)*(i+1)/steps;
        // Leave the opening on the right.
        quad(cp(32,a0,-27),cp(32,a1,-27),cp(32,a1,27),cp(32,a0,27));
        quad(cp(24,a1,-27),cp(24,a0,-27),cp(24,a0,27),cp(24,a1,27));
        quad(cp(24,a0,-27),cp(24,a1,-27),cp(32,a1,-27),cp(32,a0,-27));
        quad(cp(24,a1,27),cp(24,a0,27),cp(32,a0,27),cp(32,a1,27));
      }
      [start,end].forEach(function(a){quad(cp(24,a,-27),cp(32,a,-27),cp(32,a,27),cp(24,a,27));});
      box(-8,0,-8,105,65,10);
    } else if(type==="bracket"){
      box(0,0,0,110,70,10);
      box(-49,0,10,12,70,85);
      for(var side=-1;side<=1;side+=2){
        var y=side*29,y2=y+5;
        var a=[-43,10],b=[10,10],c=[-43,65];
        tri([a[0],y,a[1]],[b[0],y,b[1]],[c[0],y,c[1]]);
        tri([c[0],y2,c[1]],[b[0],y2,b[1]],[a[0],y2,a[1]]);
        [[a,b],[b,c],[c,a]].forEach(function(e){quad([e[0][0],y,e[0][1]],[e[1][0],y,e[1][1]],[e[1][0],y2,e[1][1]],[e[0][0],y2,e[0][1]]);});
      }
      [15,38].forEach(function(x){cylinder(x,0,10,7,2,12);});
    } else if(type==="hinge"){
      box(-37,0,0,65,100,8);
      // Second leaf stands upright, showing the hinge partly open.
      box(7,0,12,8,100,85);
      for(var h=0;h<5;h++){
        var yy=-50+h*20;
        lathe([[0,0],[9,0],[9,18],[0,18]],12,function(p){return [p[0],p[2]+yy,10+p[1]];});
      }
    } else if(type==="gear"){
      var n=48,teeth=12;
      function gp(i,r,z){var a=i/n*Math.PI*2;return [r*Math.cos(a),r*Math.sin(a),z];}
      for(var g=0;g<n;g++){
        var j=g+1;
        var r0=(g%4===0||g%4===3)?42:52;
        var r1=(j%4===0||j%4===3)?42:52;
        quad(gp(g,r0,0),gp(j,r1,0),gp(j,r1,20),gp(g,r0,20));
        quad(gp(g,r0,20),gp(j,r1,20),gp(j,14,20),gp(g,14,20));
        quad(gp(j,r1,0),gp(g,r0,0),gp(g,14,0),gp(j,14,0));
        quad(gp(j,14,0),gp(g,14,0),gp(g,14,30),gp(j,14,30));
        quad(gp(g,23,30),gp(j,23,30),gp(j,14,30),gp(g,14,30));
        quad(gp(g,23,20),gp(j,23,20),gp(j,23,30),gp(g,23,30));
      }
    } else if(type==="cap"){
      lathe([[0,0],[42,0],[45,4],[45,24],[40,31],[34,34],[0,34]],24);
      for(var c=0;c<20;c++){
        var ca=c/20*Math.PI*2;
        cylinder(Math.cos(ca)*44,Math.sin(ca)*44,4,2.4,21,6);
      }
      lathe([[20,34],[20,36],[25,36],[25,34]],24);
    } else if(type==="comb"){
      box(0,32,0,130,22,12);
      for(var t=0;t<16;t++){
        var x=-60+t*8;
        box(x,-7,0,4.5,58,9);
      }
    } else if(type==="housing"){
      box(0,0,0,120,85,8);
      box(0,-39,8,120,7,45);
      box(0,39,8,120,7,45);
      box(-56.5,0,8,7,71,45);
      box(56.5,0,8,7,71,45);
      [[-43,-26],[-43,26],[43,-26],[43,26]].forEach(function(p){cylinder(p[0],p[1],8,6,22,10);});
      box(0,0,8,5,71,20);
    } else {
      box(0,0,0,100,75,18);
      box(-12,0,18,65,50,28);
      cylinder(25,12,18,17,35,12);
    }

    var min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    tris.forEach(function(t){t.forEach(function(p){for(var i=0;i<3;i++){min[i]=Math.min(min[i],p[i]);max[i]=Math.max(max[i],p[i]);}});});
    var dims=max.map(function(v,i){return v-min[i];});
    var scale=145/Math.max(dims[0],dims[1],dims[2]);
    var out=tris.map(function(t){return t.map(function(p){return p.map(function(v){return v*scale;});});});
    return {
      rawTris:out,
      min:min.map(function(v){return v*scale;}),
      max:max.map(function(v){return v*scale;}),
      dims:dims.map(function(v){return v*scale;})
    };
  }
  var cache={};
  window.EmitRunPartShapes={
    typeOf:typeOf,
    make:function(m){
      var type=typeOf(m);
      if(!cache[type])cache[type]=create(type);
      return {type:type,mesh:cache[type],color:types[type]?types[type].color:[.64,.72,.84]};
    }
  };
})();
