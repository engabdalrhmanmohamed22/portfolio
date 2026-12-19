/* ==========================================================================
   scene3d.js — the architecture viewer.

   Every scene is laid out on a sphere: nodes sit on the surface, edges follow
   great-circle arcs, zones become caps and bands, and the camera orbits the
   globe in any direction. Node chips are screen-aligned (billboards) and fade
   as they turn to the far side.

   The viewer also plays scenarios: a scenario is a list of timed steps, each
   one setting node states, choosing which flows animate and saying a line of
   narration. Scenario definitions arrive from the API with the scene; nothing
   about a project or a scenario is written here.

   Three jobs, one engine:
     .scene-host            inline globe on the home / project page
     .holo                  small decorative globe on a project card
     #ps3Stage (overlay)    full-page scene with the detail sheet
   ========================================================================== */

(function () {
  "use strict";

  var NS = "http://www.w3.org/2000/svg";
  var FOCAL = 1500;
  var DOLLY = 700;
  var DRAG_LIMIT = 9;
  var RADIUS = 500;          /* world radius of the globe */
  var READABLE = 0.66;       /* chip scale we aim for when the globe would be tiny */
  var READABLE_FULL = 0.95;  /* same, for the full-page scene */
  var MAX_DOTS = 9;          /* packets available per flow */

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function el(name) { return document.createElementNS(NS, name); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function iconSvg(icons, glyph, color, size) {
    var body = icons[glyph] || "";
    return '<svg viewBox="0 0 24 24" aria-hidden="true" width="' + size + '" height="' + size + '">' +
      '<rect width="24" height="24" rx="6" fill="' + esc(color || "#3D4759") + '"></rect>' +
      '<g fill="none" stroke="#F3F1EC" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" opacity=".92">' +
      body + "</g></svg>";
  }

  /* ---------- sphere geometry -------------------------------------------- */

  /* slerp between two points on the unit sphere, radius kept per call */
  function slerp(a, b, t, radius) {
    var ax = a[0], ay = a[1], az = a[2], bx = b[0], by = b[1], bz = b[2];
    var dot = (ax * bx + ay * by + az * bz) / (radius * radius);
    dot = clamp(dot, -1, 1);
    var omega = Math.acos(dot);
    if (omega < 1e-4) {
      return [ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t];
    }
    var so = Math.sin(omega);
    var k1 = Math.sin((1 - t) * omega) / so;
    var k2 = Math.sin(t * omega) / so;
    return [k1 * ax + k2 * bx, k1 * ay + k2 * by, k1 * az + k2 * bz];
  }

  /* arc length sampling along an arbitrary polyline */
  function sampleLine(pts, n) {
    if (pts.length === 2) {
      var out = [], i, t;
      for (i = 0; i <= n; i++) {
        t = i / n;
        out.push([
          pts[0][0] + (pts[1][0] - pts[0][0]) * t,
          pts[0][1] + (pts[1][1] - pts[0][1]) * t,
          pts[0][2] + (pts[1][2] - pts[0][2]) * t
        ]);
      }
      return out;
    }
    var cum = [0], total = 0, j;
    for (j = 1; j < pts.length; j++) {
      total += Math.sqrt(
        Math.pow(pts[j][0] - pts[j - 1][0], 2) +
        Math.pow(pts[j][1] - pts[j - 1][1], 2) +
        Math.pow(pts[j][2] - pts[j - 1][2], 2)
      );
      cum.push(total);
    }
    var res = [];
    for (var s = 0; s <= n; s++) {
      var d = (s / n) * total, lo = 0, hi = cum.length - 1;
      while (lo < hi - 1) {
        var mid = (lo + hi) >> 1;
        if (cum[mid] <= d) lo = mid; else hi = mid;
      }
      var seg = cum[hi] - cum[lo] || 1;
      var u = (d - cum[lo]) / seg;
      res.push([
        pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u,
        pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u,
        pts[lo][2] + (pts[hi][2] - pts[lo][2]) * u
      ]);
    }
    return res;
  }

  /* ------------------------------------------------------------------ */

  function Viewer(host, scene, icons, options) {
    this.host = host;
    this.scene = scene;
    this.icons = icons || {};
    this.opts = options || {};
    this.mode = this.opts.mode || "inline";
    this.mini = this.mode === "mini";
    this.W = 0;
    this.H = 0;
    this.yaw = this.yawT = -0.42;
    this.pitch = this.pitchT = 0.26;
    this.zoom = this.zoomT = 1;
    this.zoomInit = 1;
    this.scale = 1;
    this.offX = this.offXT = 0;
    this.offY = this.offYT = 0;
    this.sel = null;
    this.moved = 0;
    this.touched = false;
    this.raf = null;
    this.t0 = 0;
    this.driftUntil = 0;
    this.nodes = [];
    this.byId = {};
    this.edges = [];
    this.edgeMap = {};
    this.zones = [];
    this.flows = [];
    this.scenario = null;
    this.scnStep = -1;
    this.scnT0 = 0;
    this.states = {};
    this.onPick = this.opts.onPick || null;
    this.onClear = this.opts.onClear || null;
    this.onOpen = this.opts.onOpen || null;
    this.onCaption = this.opts.onCaption || null;
    this.onScenarioEnd = this.opts.onScenarioEnd || null;
    this.onHud = this.opts.onHud || null;
    this.onStep = this.opts.onStep || null;
    this.onScenarioHold = this.opts.onScenarioHold || null;
    this.onQuizPick = this.opts.onQuizPick || null;
    this.quiz = false;
    this.quizFocus = null;
    this.build();
    this.bind();
    this.resize();
  }

  /* plane coordinates (the JSON layout) -> point on the globe */
  Viewer.prototype.map = function (x, y, z) {
    var dx = (x - this.cx) / this.R2d;
    var dy = (y - this.cy) / this.R2d;
    var r = Math.sqrt(dx * dx + dy * dy);
    if (r > 1) { dx /= r; dy /= r; r = 1; }
    var theta = r * (Math.PI / 2) * (this.spread || 0.96);
    var phi = Math.atan2(dy, dx);
    var rad = RADIUS + (z || 0) * 0.13;
    var st = Math.sin(theta);
    return [
      Math.cos(phi) * st * rad,
      Math.sin(phi) * st * rad,
      Math.cos(theta) * rad
    ];
  };

  Viewer.prototype.build = function () {
    var self = this;
    var d = this.scene;
    this.host.innerHTML = "";
    this.host.classList.add("s3-host");
    if (this.mini) this.host.classList.add("s3-mini");

    this.svg = el("svg");
    this.svg.setAttribute("class", "s3-svg");
    this.svg.setAttribute("aria-hidden", "true");
    this.gWire = el("g");
    this.gZones = el("g");
    this.gEdges = el("g");
    this.gPkts = el("g");
    this.svg.appendChild(this.gWire);
    this.svg.appendChild(this.gZones);
    this.svg.appendChild(this.gEdges);
    this.svg.appendChild(this.gPkts);
    this.host.appendChild(this.svg);

    /* the plane bounding box the JSON was authored in becomes the sphere */
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    d.nodes.forEach(function (n) {
      x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x);
      y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y);
    });
    (d.zones || []).forEach(function (z) {
      x0 = Math.min(x0, z.x); x1 = Math.max(x1, z.x + z.w);
      y0 = Math.min(y0, z.y); y1 = Math.max(y1, z.y + z.h);
    });
    this.cx = (x0 + x1) / 2;
    this.cy = (y0 + y1) / 2;
    this.R2d = Math.max((x1 - x0) / 2, (y1 - y0) / 2, 60);
    this.spread = (d.layout && d.layout.spread) || 0.96;

    /* wireframe globe */
    var i, j, pts, line;
    for (i = 0; i < 12; i++) {
      pts = [];
      for (j = 0; j <= 36; j++) {
        var lat = -Math.PI / 2 + (j / 36) * Math.PI;
        var lon = (i / 12) * Math.PI * 2;
        pts.push([
          Math.cos(lat) * Math.cos(lon) * RADIUS,
          Math.cos(lat) * Math.sin(lon) * RADIUS,
          Math.sin(lat) * RADIUS
        ]);
      }
      line = el("path");
      line.setAttribute("class", "s3-wire");
      this.gWire.appendChild(line);
      pts.line = line;
      this._meridians = this._meridians || [];
      this._meridians.push(pts);
    }
    for (i = -2; i <= 2; i++) {
      if (i === 0) continue;
      pts = [];
      for (j = 0; j <= 36; j++) {
        var a = (j / 36) * Math.PI * 2;
        var r2 = Math.cos((i / 5) * (Math.PI / 2)) * RADIUS;
        pts.push([Math.cos(a) * r2, Math.sin(a) * r2, Math.sin((i / 5) * (Math.PI / 2)) * RADIUS]);
      }
      line = el("path");
      line.setAttribute("class", "s3-wire");
      this.gWire.appendChild(line);
      pts.line = line;
      this._parallels = this._parallels || [];
      this._parallels.push(pts);
    }
    var equator = el("path");
    equator.setAttribute("class", "s3-wire s3-wire-equator");
    this.gWire.appendChild(equator);
    this._equator = equator;

    /* node chips (billboards) */
    d.nodes.forEach(function (n) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "s3-node" + (self.mini ? " s3-node--mini" : "");
      b.setAttribute("data-id", n.id);
      b.setAttribute("aria-label", n.t + (n.s ? ", " + n.s : "") + ". Open details.");
      if (self.mini) b.tabIndex = -1;
      b.innerHTML = '<span class="ic">' + iconSvg(self.icons, n.g, n.c, self.mini ? 20 : 26) + "</span>" +
        '<span class="tx"><span class="t">' + esc(n.t) + "</span>" +
        (n.s ? '<span class="s">' + esc(n.s) + "</span>" : "") + "</span>" +
        '<span class="st-badge" aria-hidden="true"></span>';
      b.addEventListener("click", function (e) {
        if (e.detail !== 0) return;
        e.preventDefault();
        self.activate(n.id);
      });
      if (n.hidden) b.classList.add("s3-gone");
      self.host.appendChild(b);
      var rec = { d: n, el: b, origHidden: !!n.hidden };
      self.nodes.push(rec);
      self.byId[n.id] = rec;
    });

    /* edges: arcs along the surface */
    (d.edges || []).forEach(function (e) {
      var pts = self.edgeArc(e);
      if (!pts) return;
      var path = el("path");
      path.setAttribute("class", "s3-edge" + (e.dash ? " dash" : "") + (e.hidden ? " off" : ""));
      if (e.f) path.setAttribute("data-flow", e.f);
      self.gEdges.appendChild(path);
      var rec = { d: e, pts: pts, el: path };
      self.edges.push(rec);
      if (e.a && e.b) {
        self.edgeMap[e.a + ">" + e.b] = rec;
        self.edgeMap[e.b + ">" + e.a] = rec;
      }
    });

    /* zones: caps and bands on the surface */
    this.zones = (d.zones || []).map(function (zn) {
      var patch = el("path");
      patch.setAttribute("class", "s3-zone");
      var rim = el("path");
      rim.setAttribute("class", "s3-zone-rim");
      var label = el("text");
      label.setAttribute("class", "s3-zlabel");
      label.textContent = zn.l || "";
      self.gZones.appendChild(patch);
      self.gZones.appendChild(rim);
      self.gZones.appendChild(label);
      return { d: zn, el: patch, rim: rim, tx: label };
    });

    /* flow packets: a pool of dots per flow, shown in different numbers
       depending on whether a scenario is running */
    var ci = 0;
    (d.flows || []).forEach(function (f) {
      var pts = self.flowPoints(f);
      if (!pts || pts.length < 2) return;
      var cum = [0], total = 0, k;
      for (k = 1; k < pts.length; k++) {
        var p = pts[k - 1], q = pts[k];
        total += Math.sqrt(Math.pow(q[0] - p[0], 2) + Math.pow(q[1] - p[1], 2) + Math.pow(q[2] - p[2], 2));
        cum.push(total);
      }
      var dots = [];
      for (k = 0; k < MAX_DOTS; k++) {
        var c = el("circle");
        c.setAttribute("class", "s3-pkt");
        c.setAttribute("fill", f.c || "#CBA36B");
        c.setAttribute("r", "3");
        c.setAttribute("opacity", "0");
        self.gPkts.appendChild(c);
        dots.push({ el: c, off: k / MAX_DOTS, prev: 0 });
      }
      self.flows.push({ d: f, pts: pts, cum: cum, total: total, dots: dots, phase: (ci++ * 0.29) % 1 });
    });

    /* burst rings: a blocked packet dies against a node */
    this.bursts = [];
    for (var bi = 0; bi < 12; bi++) {
      var ring = el("circle");
      ring.setAttribute("class", "s3-burst");
      ring.setAttribute("r", "0");
      ring.setAttribute("opacity", "0");
      this.gPkts.appendChild(ring);
      this.bursts.push({ el: ring, t0: 0, on: false });
    }
  };

  Viewer.prototype.pos = function (id) {
    var rec = this.byId[id];
    return rec ? this.map(rec.d.x, rec.d.y, rec.d.z || 0) : null;
  };

  Viewer.prototype.edgeArc = function (e) {
    var a = e.a ? this.pos(e.a) : null;
    var b = e.b ? this.pos(e.b) : null;
    if (e.p && e.p.length === 2) {
      a = this.map(e.p[0][0], e.p[0][1], e.p[0][2] || 0);
      b = this.map(e.p[1][0], e.p[1][1], e.p[1][2] || 0);
    }
    if (!a || !b) return null;
    var out = [], i;
    for (i = 0; i <= 24; i++) out.push(slerp(a, b, i / 24, RADIUS));
    if (e.curve) {
      /* bow the arc away from the surface a little */
      out = out.map(function (p, idx) {
        var u = idx / 24;
        var bow = Math.sin(u * Math.PI) * Math.abs(e.curve) * 120;
        var len = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]) || 1;
        var f = (len + bow) / len;
        return [p[0] * f, p[1] * f, p[2] * f];
      });
    }
    return out;
  };

  Viewer.prototype.flowPoints = function (f) {
    var out = [], i;
    function push(p) {
      if (!out.length) { out.push(p); return; }
      var l = out[out.length - 1];
      if (Math.abs(l[0] - p[0]) < 0.5 && Math.abs(l[1] - p[1]) < 0.5 && Math.abs(l[2] - p[2]) < 0.5) return;
      out.push(p);
    }
    var items = f.path || [];
    for (i = 0; i < items.length - 1; i++) {
      var a = items[i], b = items[i + 1];
      var aId = typeof a === "string", bId = typeof b === "string";
      var pa = aId ? this.pos(a) : this.map(a[0], a[1], a[2] || 0);
      var pb = bId ? this.pos(b) : this.map(b[0], b[1], b[2] || 0);
      if (!pa || !pb) continue;
      var seg, e = (aId && bId) ? this.edgeMap[a + ">" + b] : null;
      if (e) {
        seg = (e.d.a === a) ? e.pts.slice() : e.pts.slice().reverse();
        seg = sampleLine(seg, 16);
      } else {
        seg = [];
        for (var s = 0; s <= 12; s++) seg.push(slerp(pa, pb, s / 12, RADIUS));
      }
      for (var k = 0; k < seg.length; k++) push(seg[k]);
    }
    return out;
  };

  Viewer.prototype.project = function (p) {
    var X = p[0] - this.tgt[0], Y = p[1] - this.tgt[1], Z = (p[2] || 0) - this.tgt[2];
    var cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    var x1 = X * cy - Z * sy;
    var z1 = X * sy + Z * cy;
    var cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    var y1 = Y * cp - z1 * sp;
    var z2 = Y * sp + z1 * cp;
    /* the camera dollies in as you zoom, so the near surface swells */
    var depth = z2 * (1 + (this.zoom - 1) * 0.55);
    var k = (FOCAL + DOLLY) / Math.max(220, FOCAL + DOLLY - depth);
    var s = this.scale * k;
    return {
      x: this.W / 2 + (this.baseOffX || 0) + this.offX + x1 * s,
      y: this.H / 2 + this.offY + y1 * s,
      k: k,
      z: z2,
      facing: clamp(z2 / RADIUS, -1, 1)
    };
  };

  Viewer.prototype.resize = function () {
    var w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h) return;
    this.W = w;
    this.H = h;

    /* the globe, plus a margin for the chips that stick out at the edge */
    this.fit = (Math.min(w, h) / (2.28 * RADIUS)) * 0.98;

    this.svg.setAttribute("width", w);
    this.svg.setAttribute("height", h);
    this.svg.setAttribute("viewBox", "0 0 " + w + " " + h);

    if (!this._sized) {
      this._sized = true;
      var zoomInit;
      if (w <= 860) {
        /* phones: keep the globe in frame, it is the point of the thing */
        zoomInit = clamp((1.16 * Math.min(w, h)) / (2 * RADIUS * this.fit), 1, 2.4);
      } else {
        var target = this.mode === "full" ? READABLE_FULL : READABLE;
        zoomInit = this.fit >= target ? 1 : clamp(target / this.fit, 1, 2.8);
      }
      this.zoomInit = zoomInit;
      this.zoom = this.zoomT = this.zoomInit;
      this.zMin = 0.78;
      this.zMax = Math.max(3.2, this.zoomInit * 2.2);
      this.tgt = [0, 0, 0];
      this.tgtT = [0, 0, 0];
    }
    this.baseOffX = w > 860 && this.mode === "full" ? 56 : 0;
    this.scale = this.fit * this.zoom;
    this.draw();
  };

  Viewer.prototype.draw = function () {
    if (!this.W) return;
    var self = this;
    var s = this.fit * this.zoom;
    this.scale = s;

    /* wireframe */
    function stroke(pts, node) {
      var d = "", q;
      for (var i = 0; i < pts.length; i++) {
        q = self.project(pts[i]);
        d += (i ? "L" : "M") + q.x.toFixed(1) + " " + q.y.toFixed(1);
      }
      node.setAttribute("d", d);
    }
    this._meridians.forEach(function (m) { stroke(m, m.line); });
    this._parallels.forEach(function (m) { stroke(m, m.line); });
    if (this._equator) {
      var eq = [];
      for (var j = 0; j <= 48; j++) {
        var a = (j / 48) * Math.PI * 2;
        eq.push([Math.cos(a) * RADIUS, Math.sin(a) * RADIUS, 0]);
      }
      stroke(eq, this._equator);
    }

    /* node chips */
    var boxes = [];
    this.nodes.forEach(function (n) {
      if (n.d.hidden) {
        n.el.style.opacity = "0";
        n.el.style.pointerEvents = "none";
        n.el.tabIndex = -1;
        return;
      }
      var p = self.project(self.map(n.d.x, n.d.y, n.d.z || 0));
      var face = p.facing;
      var front = face > -0.05;
      var cs = clamp(p.k * s, self.W <= 860 ? 0.66 : 0.42, 1.5);
      cs *= 0.88 + 0.12 * (face + 1) / 2;
      if (self.sel === n.d.id) cs *= 1.22;
      var active = !self.scenario || !self.scnNodes || !!self.scnNodes[n.d.id];
      if (self.scenario && active) cs *= 1.24;
      n.el.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px) scale(" +
        cs.toFixed(3) + ") translate(-50%,-50%)";
      n.el.style.zIndex = String(1000 + Math.round(p.z));
      var op = front ? 0.6 + 0.4 * clamp((face + 0.05) / 0.75, 0, 1) : 0.26;
      if (self.sel && self.sel !== n.d.id) op *= 0.5;
      if (self.scenario && self.scnNodes) op = active ? Math.max(op, 0.95) : 0.2;
      if (self.quizFocus) {
        var focus = !!self.quizFocus[n.d.id];
        if (focus) cs *= 1.3;
        op = focus ? Math.max(op, 0.98) : Math.min(op, 0.12);
        n.el.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px) scale(" +
          cs.toFixed(3) + ") translate(-50%,-50%)";
      }
      n.el.style.opacity = op.toFixed(2);
      n.el.classList.toggle("back", !front);
      n.el.classList.toggle("sel", self.sel === n.d.id);
      n.el.classList.toggle("dim", !!self.sel && self.sel !== n.d.id);
      if (!self.mini && !self.byId[n.d.id].locked) {
        n.el.style.pointerEvents = front ? "" : "none";
        n.el.tabIndex = front ? 0 : -1;
      }
      n.k = p.k;
      n.face = face;
      if (!self.mini) {
        var w = n.el.offsetWidth * cs, hh = n.el.offsetHeight * cs;
        boxes.push({ x0: p.x - w / 2 - 6, x1: p.x + w / 2 + 6, y0: p.y - hh / 2 - 6, y1: p.y + hh / 2 + 6 });
      }
    });

    /* zones as surface patches */
    this.zones.forEach(function (zn) {
      var d = zn.d;
      var per = [];
      var steps = 10, i;
      for (i = 0; i <= steps; i++) per.push([d.x + (d.w * i) / steps, d.y]);
      for (i = 0; i <= steps; i++) per.push([d.x + d.w, d.y + (d.h * i) / steps]);
      for (i = 0; i <= steps; i++) per.push([d.x + d.w - (d.w * i) / steps, d.y + d.h]);
      for (i = 0; i <= steps; i++) per.push([d.x, d.y + d.h - (d.h * i) / steps]);
      var path = "", q, minFace = 1;
      for (i = 0; i < per.length; i++) {
        q = self.project(self.map(per[i][0], per[i][1], d.z || 0));
        path += (i ? "L" : "M") + q.x.toFixed(1) + " " + q.y.toFixed(1);
        minFace = Math.min(minFace, q.facing);
      }
      zn.el.setAttribute("d", path + "Z");
      zn.rim.setAttribute("d", path + "Z");
      var vis = clamp((minFace + 0.35) / 0.8, 0.12, 1);
      if (self.scenario) vis *= 0.45;
      zn.el.setAttribute("opacity", vis.toFixed(2));
      zn.rim.setAttribute("opacity", vis.toFixed(2));

      var mid = self.project(self.map(d.x + d.w / 2, d.y + d.h / 2, d.z || 0));
      var fs = clamp(10.5 * s * 1.1, 8.5, 12.5);
      zn.tx.setAttribute("x", mid.x.toFixed(1));
      zn.tx.setAttribute("y", mid.y.toFixed(1));
      zn.tx.setAttribute("font-size", fs.toFixed(1));
      zn.tx.setAttribute("text-anchor", "middle");
      zn.tx.setAttribute("opacity", (mid.facing > -0.1 ? clamp(0.35 + mid.facing, 0.25, 1) : 0.12).toFixed(2));
    });

    /* edges */
    this.edges.forEach(function (e) {
      var pts = sampleLine(e.pts, 22);
      var path = "", q, face = 0;
      for (var i = 0; i < pts.length; i++) {
        q = self.project(pts[i]);
        path += (i ? "L" : "M") + q.x.toFixed(1) + " " + q.y.toFixed(1);
        face = Math.max(face, q.facing);
      }
      e.el.setAttribute("d", path);
      var touches = self.sel && (e.d.a === self.sel || e.d.b === self.sel);
      e.el.classList.toggle("hl", !!touches);
      e.el.classList.toggle("dim", !!self.sel && !touches);
      e.face = face;
    });
  };

  Viewer.prototype.pointAt = function (f, t) {
    var d = t * f.total, cum = f.cum, lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    var seg = cum[hi] - cum[lo] || 1;
    var u = (d - cum[lo]) / seg;
    var a = f.pts[lo], b = f.pts[hi];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  };

  Viewer.prototype.step = function (dt, now) {
    if (!this.touched && now < this.driftUntil) this.yawT += 0.00004 * dt;
    var e = 1 - Math.pow(0.001, dt / 1000);
    this.yaw += (this.yawT - this.yaw) * e;
    this.pitch += (this.pitchT - this.pitch) * e;
    this.zoom += (this.zoomT - this.zoom) * e;
    this.offX += (this.offXT - this.offX) * e;
    this.offY += (this.offYT - this.offY) * e;
    for (var i = 0; i < 3; i++) this.tgt[i] += (this.tgtT[i] - this.tgt[i]) * e;
    this.draw();
    this.tickScenario(now);

    if (reduceMotion) return;
    var t = now - this.t0;
    var scen = !!this.scenario;
    this.flows.forEach(function (f) {
      var speed = (f.d.speed || 180) * (scen ? 1.7 : 1);
      var visible = (!this.activeFlows || this.activeFlows[f.d.id]) && (!f.d.hidden || !!this.activeFlows);
      var span = f.total;
      var blocked = false;
      if (scen && this.scnBlock && visible) {
        var blockId = typeof this.scnBlock === "string" ? this.scnBlock : this.scnBlock[f.d.id];
        if (blockId) {
          var cap = this.distanceAtNode(f, blockId);
          if (cap > 20 && cap < f.total) { span = cap; blocked = true; }
        }
      }
      var shown = !visible ? 0 : (scen ? f.dots.length : 3);
      f.dots.forEach(function (dot, di) {
        if (di >= shown) {
          if (dot.el.getAttribute("opacity") !== "0") dot.el.setAttribute("opacity", "0");
          return;
        }
        var u = ((t / 1000) * speed / span + dot.off + f.phase) % 1;
        var p = this.project(this.pointAtDistance(f, u * span));
        var rr = (scen ? 7.2 : 4.2) * p.k;
        var op = 1;
        if (scen) {
          if (u > 0.9) {
            var k2 = (1 - u) / 0.1;
            rr *= 1 + (1 - k2) * 1.1;
            op = Math.max(0, k2);
          }
          if (blocked && u < dot.prev) this.fireBurst(p, f.d.c);
          dot.prev = u;
        } else if (u > 0.97 || u < 0.02) {
          op = 0.15;
        }
        if (p.facing < -0.15) op *= 0.12;
        dot.el.setAttribute("cx", p.x.toFixed(1));
        dot.el.setAttribute("cy", p.y.toFixed(1));
        dot.el.setAttribute("r", rr.toFixed(2));
        dot.el.setAttribute("opacity", op.toFixed(2));
      }, this);
    }, this);
    this.tickBursts(now);
  };

  Viewer.prototype.pointAtDistance = function (f, d) {
    var cum = f.cum, lo = 0, hi = cum.length - 1;
    if (d <= 0) return f.pts[0];
    if (d >= f.total) return f.pts[hi];
    while (lo < hi - 1) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid;
    }
    var seg = cum[hi] - cum[lo] || 1;
    var u = (d - cum[lo]) / seg;
    var a = f.pts[lo], b = f.pts[hi];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  };

  /* how far along a flow a node sits, so packets can stop there */
  Viewer.prototype.distanceAtNode = function (f, nodeId) {
    var target = this.pos(nodeId);
    if (!target) return -1;
    var best = -1, bestD = 1e9;
    for (var i = 0; i < f.pts.length; i++) {
      var p = f.pts[i];
      var d = Math.pow(p[0] - target[0], 2) + Math.pow(p[1] - target[1], 2) + Math.pow(p[2] - target[2], 2);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best >= 0 ? f.cum[best] : -1;
  };

  Viewer.prototype.fireBurst = function (p, color) {
    for (var i = 0; i < this.bursts.length; i++) {
      var b = this.bursts[i];
      if (b.on) continue;
      b.on = true;
      b.t0 = performance.now();
      b.x = p.x;
      b.y = p.y;
      b.el.setAttribute("fill", "none");
      b.el.setAttribute("stroke", color || "#DD344C");
      return;
    }
  };

  Viewer.prototype.tickBursts = function (now) {
    for (var i = 0; i < this.bursts.length; i++) {
      var b = this.bursts[i];
      if (!b.on) continue;
      var age = now - b.t0;
      if (age > 620) {
        b.on = false;
        b.el.setAttribute("opacity", "0");
        b.el.setAttribute("r", "0");
        continue;
      }
      var k = age / 620;
      b.el.setAttribute("cx", b.x.toFixed(1));
      b.el.setAttribute("cy", b.y.toFixed(1));
      b.el.setAttribute("r", (4 + k * 20).toFixed(1));
      b.el.setAttribute("stroke-width", (2.4 * (1 - k)).toFixed(2));
      b.el.setAttribute("opacity", (0.95 * (1 - k)).toFixed(2));
    }
  };

  Viewer.prototype.start = function () {
    if (this.raf) return;
    var self = this;
    this.t0 = performance.now();
    this.driftUntil = this.t0 + 12000;
    var last = this.t0;
    function tick(now) {
      var dt = Math.min(80, now - last);
      last = now;
      self.step(dt, now);
      self.raf = requestAnimationFrame(tick);
    }
    this.raf = requestAnimationFrame(tick);
  };

  Viewer.prototype.stop = function () {
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
  };

  Viewer.prototype.pan = function (dx, dy) {
    var c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
    var cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    var ex = [c, 0, -sn];
    var ey = [-sn * sp, cp, -c * sp];
    var k = 1 / (this.scale || 1);
    for (var i = 0; i < 3; i++) {
      this.tgtT[i] -= (ex[i] * dx + ey[i] * dy) * k;
      this.tgt[i] = this.tgtT[i];
    }
    this.draw();
  };

  Viewer.prototype.zoomTo = function (z, immediate) {
    this.zoomT = clamp(z, this.zMin || 0.78, this.zMax || 3.2);
    if (immediate) {
      this.zoom = this.zoomT;
      this.draw();
    }
  };

  Viewer.prototype.nodeAt = function (clientX, clientY) {
    var hit = document.elementFromPoint(clientX, clientY);
    var node = hit && hit.closest ? hit.closest(".s3-node") : null;
    if (node && this.host.contains(node) && !node.classList.contains("back")) return node.getAttribute("data-id");
    return null;
  };

  Viewer.prototype.activate = function (id) {
    if (this.quiz && this.onQuizPick) { this.onQuizPick(id); return; }
    if (this.mode === "full") this.pick(id);
    else if (this.onOpen) this.onOpen(id);
  };

  Viewer.prototype.bind = function () {
    var self = this;
    var st = this.host;
    var pointers = new Map();
    var pinch = null;
    var downNode = null;
    var moved = 0;

    st.addEventListener("pointerdown", function (e) {
      if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
      try { st.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
      if (pointers.size === 1) {
        moved = 0;
        downNode = e.target && e.target.closest ? e.target.closest(".s3-node") : null;
        st.classList.add("grabbing");
        self.touched = true;
      }
      if (pointers.size === 2) {
        var a = Array.from(pointers.values());
        pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 };
      }
    });

    st.addEventListener("pointermove", function (e) {
      var p = pointers.get(e.pointerId);
      if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      var button = p.button;
      p.x = e.clientX;
      p.y = e.clientY;

      if (pointers.size >= 2) {
        var a = Array.from(pointers.values());
        var d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        var mx = (a[0].x + a[1].x) / 2, my = (a[0].y + a[1].y) / 2;
        if (pinch && pinch.d > 0 && d > 0) self.zoomTo(self.zoom * (d / pinch.d), true);
        if (pinch) self.pan(mx - pinch.mx, my - pinch.my);
        pinch = { d: d, mx: mx, my: my };
        moved = 99;
        return;
      }

      moved += Math.abs(dx) + Math.abs(dy);

      if (button === 1 || e.shiftKey) {
        self.pan(dx, dy);
        return;
      }
      self.yawT += dx * 0.0062;
      self.pitchT = clamp(self.pitchT - dy * 0.0052, -1.45, 1.45);
      self.yaw = self.yawT;
      self.pitch = self.pitchT;
    });

    function end(e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size) return;
      st.classList.remove("grabbing");
      if (moved < DRAG_LIMIT) {
        var id = self.nodeAt(e.clientX, e.clientY) ||
          (downNode && st.contains(downNode) && !downNode.classList.contains("back") ? downNode.getAttribute("data-id") : null);
        if (id) self.activate(id);
        else if (self.mode === "full" && self.sel) self.clear();
      }
      downNode = null;
      moved = 0;
    }
    st.addEventListener("pointerup", end);
    st.addEventListener("pointercancel", end);
    st.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse" && pointers.size) end(e);
    });

    if (this.mode === "full") {
      st.addEventListener("wheel", function (e) {
        e.preventDefault();
        self.touched = true;
        self.zoomTo(self.zoom * Math.exp(-e.deltaY * 0.0011), true);
      }, { passive: false });
    }

    st.addEventListener("dblclick", function (e) {
      if (e.target.closest(".s3-node")) return;
      self.reset();
    });
  };

  Viewer.prototype.reset = function () {
    /* the fit button pulls back until the whole globe is in frame */
    this.tgtT = [0, 0, 0];
    this.tgt = [0, 0, 0];
    this.zoomT = 1;
    this.pitchT = 0.26;
    this.yawT = -0.42;
    this.offXT = 0;
    this.offYT = 0;
    this.touched = true;
    this.draw();
  };

  Viewer.prototype.pick = function (id) {
    if (this.quiz && this.onQuizPick) { this.onQuizPick(id); return; }
    if (this.sel === id) {
      this.clear();
      return;
    }
    var rec = this.byId[id];
    if (!rec) return;
    var n = rec.d;
    var p = this.map(n.x, n.y, n.z || 0);
    this.sel = id;
    /* bring the node round to the front if it is on the far side */
    var wantYaw = Math.atan2(p[0], p[2]);
    var wantPitch = Math.atan2(p[1], Math.sqrt(p[0] * p[0] + p[2] * p[2]));
    var dyaw = ((wantYaw - this.yawT + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yawT = this.yawT + dyaw;
    this.pitchT = clamp(wantPitch, -1.1, 1.1);
    this.zoomT = clamp(Math.max(this.zoom, this.zoomInit * (this.W <= 860 ? 1.15 : 1.08)), this.zMin, this.zMax);
    this.touched = true;
    var wide = this.W > 860;
    this.offXT = wide ? -Math.min(190, this.W * 0.15) : 0;
    this.offYT = wide ? 0 : -Math.round(this.H * 0.18);
    this.draw();
    if (this.onPick) this.onPick(id, n);
  };

  Viewer.prototype.clear = function () {
    this.sel = null;
    this.tgtT = [0, 0, 0];
    this.zoomT = this.zoomInit;
    this.offXT = 0;
    this.offYT = 0;
    this.draw();
    if (this.onClear) this.onClear();
  };

  /* pull back until every visible chip is inside the stage, for the challenge */
  Viewer.prototype.fitChips = function () {
    var host = this.host;
    if (!host) return;
    for (var pass = 0; pass < 8; pass++) {
      var hb = host.getBoundingClientRect();
      var W = hb.width, H = hb.height, over = 0;
      this.nodes.forEach(function (n) {
        if (n.d.hidden) return;
        var r = n.el.getBoundingClientRect();
        var left = r.left - hb.left, right = r.right - hb.left;
        var top = r.top - hb.top, bot = r.bottom - hb.top;
        if (left < 6) over = Math.max(over, 6 - left);
        if (right > W - 6) over = Math.max(over, right - (W - 6));
        if (top < 6) over = Math.max(over, 6 - top);
        if (bot > H - 6) over = Math.max(over, bot - (H - 6));
      });
      if (!over) break;
      this.zoomT = Math.max(this.zMin, this.zoomT * 0.88);
      this.zoom = this.zoomT;
      this.draw();
    }
  };

  /* a node the deploy run brings online: hidden until a step reveals it */
  Viewer.prototype.revealNode = function (id) {
    var rec = this.byId[id];
    if (!rec || !rec.d.hidden) return false;
    rec.d.hidden = false;
    rec.el.classList.remove("s3-gone");
    rec.el.classList.add("s3-new");
    var chip = rec.el;
    setTimeout(function () { chip.classList.remove("s3-new"); }, 1800);
    this.draw();
    return true;
  };

  /* the on-call challenge: mark the node that was clicked, plus the right one */
  Viewer.prototype.markVerdict = function (id, verdict, rightIds) {
    var self = this;
    this.clearVerdicts();
    var focus = {};
    var rec = this.byId[id];
    if (rec) {
      rec.el.classList.add("vd-" + verdict);
      rec.el.setAttribute("data-verdict", verdict);
      focus[id] = 1;
    }
    (rightIds || []).forEach(function (rid) {
      var r = self.byId[rid];
      if (!r) return;
      focus[rid] = 1;
      if (rid !== id) r.el.classList.add("vd-hint");
    });
    this.quizFocus = focus;
    if (this.gWire) this.gWire.style.opacity = "0.45";
    this.draw();
  };

  Viewer.prototype.clearVerdicts = function () {
    this.nodes.forEach(function (n) {
      ["ok", "part", "bad", "hint"].forEach(function (v) { n.el.classList.remove("vd-" + v); });
      n.el.removeAttribute("data-verdict");
    });
    this.quizFocus = null;
    if (this.gWire && !this.scenario) this.gWire.style.opacity = "1";
    this.draw();
  };

  Viewer.prototype.neighbours = function (id) {
    var out = [], seen = {};
    (this.scene.edges || []).forEach(function (e) {
      if (!e.a || !e.b) return;
      var other = e.a === id ? e.b : (e.b === id ? e.a : null);
      if (!other || seen[other]) return;
      seen[other] = 1;
      out.push(other);
    });
    return out;
  };

  /* ---------- scenarios ---------------------------------------------- */

  Viewer.prototype.playScenario = function (scn) {
    this.stopScenario(true);
    this.scenario = scn;
    this.scnStep = -1;
    this.scnT0 = performance.now();
    this._held = false;
    this.activeFlows = null;
    this.applyStep(0);
    if (this.onScenarioStart) this.onScenarioStart(scn);
  };

  Viewer.prototype.applyStep = function (index) {
    var scn = this.scenario;
    if (!scn) return;
    var step = (scn.steps || [])[index];
    if (!step) return;
    this.scnStep = index;

    var self = this;
    this.scnNodes = {};
    if (step.nodes) {
      Object.keys(step.nodes).forEach(function (id) {
        self.setState(id, step.nodes[id]);
        self.scnNodes[id] = 1;
      });
    }
    if (step.flows) {
      this.activeFlows = {};
      step.flows.forEach(function (id) { self.activeFlows[id] = 1; });
      this.edges.forEach(function (e) {
        var on = !!(e.d.f && self.activeFlows[e.d.f]);
        e.el.classList.toggle("active", on);
        e.el.classList.toggle("muted", !!self.activeFlows && !on);
        e.el.classList.toggle("off", !!e.d.hidden && !on);
      });
      (this.scene.flows || []).forEach(function (f) {
        if (!self.activeFlows[f.id]) return;
        (f.path || []).forEach(function (p) {
          if (typeof p === "string") self.scnNodes[p] = 1;
        });
      });
    }
    if (step.reveal) {
      step.reveal.forEach(function (id) {
        if (self.revealNode(id)) self.scnNodes[id] = 1;
      });
    }
    this.scnBlock = step.blockAt || null;
    this.gWire.style.opacity = "0.4";
    if (step.focus) this.focusNode(step.focus);
    if (step.say && this.onCaption) this.onCaption(step.say, step, scn);
    if (this.onHud) this.onHud(step.hud || null);
    if (this.onStep) this.onStep(index, (scn.steps || []).length);
  };

  /* turn the globe so the node a step is about faces the viewer */
  Viewer.prototype.focusNode = function (id) {
    var rec = this.byId[id];
    if (!rec) return;
    var p = this.map(rec.d.x, rec.d.y, rec.d.z || 0);
    var facing = this.project(p).facing;
    if (facing > 0.32) return;
    var wantYaw = Math.atan2(p[0], p[2]);
    var wantPitch = Math.atan2(p[1], Math.sqrt(p[0] * p[0] + p[2] * p[2]));
    var d = ((wantYaw - this.yawT + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.yawT = this.yawT + d;
    this.pitchT = clamp(wantPitch, -0.85, 0.85);
    this.touched = true;
  };

  Viewer.prototype.setState = function (id, state) {
    var rec = this.byId[id];
    if (!rec) return;
    var el = rec.el;
    var states = ["warn", "crit", "block", "fail", "scale", "hot", "ok"];
    states.forEach(function (s) { el.classList.remove("st-" + s); });
    var value = state && state.state ? state.state : state;
    var badge = el.querySelector(".st-badge");
    if (value && value !== "ok") {
      el.classList.add("st-" + value);
      el.setAttribute("data-state", value);
      if (badge) badge.textContent = { warn: "!", crit: "!", block: "\u00d7", fail: "\u00d7", scale: "+", hot: "\u2022" }[value] || "!";
    } else {
      el.removeAttribute("data-state");
      if (badge) badge.textContent = "";
    }
    this.states[id] = value || "ok";
  };

  Viewer.prototype.clearStates = function () {
    var self = this;
    Object.keys(this.byId).forEach(function (id) {
      var rec = self.byId[id];
      if (!rec) return;
      ["warn", "crit", "block", "fail", "scale", "hot", "ok"].forEach(function (s) {
        rec.el.classList.remove("st-" + s);
      });
      rec.el.removeAttribute("data-state");
      var badge = rec.el.querySelector(".st-badge");
      if (badge) badge.textContent = "";
    });
    this.states = {};
    this.activeFlows = null;
    this.scnNodes = null;
    this.scnBlock = null;
    this.quizFocus = null;
    Object.keys(this.byId).forEach(function (id) {
      var rec = self.byId[id];
      if (!rec || !rec.origHidden) return;
      rec.d.hidden = true;
      rec.el.classList.add("s3-gone");
    });
    this.edges.forEach(function (e) { e.el.classList.remove("muted"); e.el.classList.remove("active"); });
    this.flows.forEach(function (f) {
      f.dots.forEach(function (d) { d.el.setAttribute("opacity", "0"); d.prev = 0; });
    });
    this.bursts.forEach(function (b) {
      b.on = false;
      b.el.setAttribute("opacity", "0");
      b.el.setAttribute("r", "0");
    });
    if (this.gWire) this.gWire.style.opacity = "1";
  };

  Viewer.prototype.tickScenario = function (now) {
    var scn = this.scenario;
    if (!scn) return;
    var t = now - this.scnT0;
    var steps = scn.steps || [];
    while (this.scnStep + 1 < steps.length && t >= steps[this.scnStep + 1].t) {
      this.applyStep(this.scnStep + 1);
    }
    var end = scn.duration || (steps.length ? steps[steps.length - 1].t + 2600 : 6000);
    if (t >= end) {
      if (scn.hold) {
        if (!this._held) {
          this._held = true;
          if (this.onScenarioHold) this.onScenarioHold(scn);
        }
        return;
      }
      this.stopScenario();
      if (this.onScenarioEnd) this.onScenarioEnd(scn);
    }
  };

  Viewer.prototype.stopScenario = function (silent) {
    if (!this.scenario) {
      this.clearStates();
      return;
    }
    this.scenario = null;
    this.scnStep = -1;
    this.clearStates();
    if (this.onHud) this.onHud(null);
    if (this.onStep) this.onStep(-1, 0);
    if (!silent && this.onCaption) this.onCaption(null);
    this.draw();
  };

  Viewer.prototype.destroy = function () {
    this.stop();
    if (this._io) this._io.disconnect();
    this.stopScenario(true);
    this.host.innerHTML = "";
  };

  Viewer.prototype.observe = function () {
    var self = this;
    if (!("IntersectionObserver" in window)) {
      this.start();
      return;
    }
    this._io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) self.start();
        else self.stop();
      });
    }, { rootMargin: "120px" });
    this._io.observe(this.host);
  };

  window.Scene3D = {
    Viewer: Viewer,
    icon: iconSvg,
    esc: esc,
    clamp: clamp
  };
})();
