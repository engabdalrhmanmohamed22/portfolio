/* ==========================================================================
   app.js — page behaviour and the full-page scene controller.
   Scene data comes from /api/scenes; nothing about a project is hardcoded here.
   ========================================================================== */

(function () {
  "use strict";

  var S = window.Scene3D;

  var CONFIG = (function () {
    var node = document.getElementById("page-config");
    if (!node) return {};
    try { return JSON.parse(node.textContent || "{}"); } catch (err) { return {}; }
  })();
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var data = null;

  /* ------------------------------------------------------------------ */
  /* small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function iconBox(icons, glyph, color, size) {
    return '<span class="ic" style="width:' + size + "px;height:" + size + 'px">' +
      S.icon(icons, glyph, color, size) + "</span>";
  }

  /* ------------------------------------------------------------------ */
  /* header: menu, scroll progress, active section, reveal, counters      */
  /* ------------------------------------------------------------------ */

  function initHeader() {
    var btn = $("#menuBtn");
    var menu = $("#mobileMenu");
    if (btn && menu) {
      btn.addEventListener("click", function () {
        var open = menu.hasAttribute("hidden");
        if (open) menu.removeAttribute("hidden");
        else menu.setAttribute("hidden", "");
        btn.setAttribute("aria-expanded", open ? "true" : "false");
        btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      });
      $$("a", menu).forEach(function (a) {
        a.addEventListener("click", function () {
          menu.setAttribute("hidden", "");
          btn.setAttribute("aria-expanded", "false");
        });
      });
    }

    var bar = $("#scrollProgress");
    function onScroll() {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var pct = max > 0 ? (window.scrollY / max) * 100 : 0;
      if (bar) bar.style.width = pct.toFixed(2) + "%";
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    /* active nav link */
    var links = $$(".nav-desk a[data-section]");
    var sections = links.map(function (a) { return document.getElementById(a.getAttribute("data-section")); });
    if ("IntersectionObserver" in window && sections.some(Boolean)) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          links.forEach(function (a) {
            a.classList.toggle("active", a.getAttribute("data-section") === entry.target.id);
          });
        });
      }, { rootMargin: "-45% 0px -50% 0px" });
      sections.forEach(function (s) { if (s) io.observe(s); });
    }

    /* reveal on scroll */
    var reveals = $$(".reveal");
    if (reduceMotion || !("IntersectionObserver" in window)) {
      reveals.forEach(function (r) { r.classList.add("in"); });
    } else {
      var rio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          var group = el.getAttribute("data-stagger");
          var delay = 0;
          if (group) {
            var sibs = $$('[data-stagger="' + group + '"]');
            delay = Math.min(sibs.indexOf(el), 6) * 70;
          }
          setTimeout(function () { el.classList.add("in"); }, delay);
          rio.unobserve(el);
        });
      }, { rootMargin: "0px 0px -48px 0px", threshold: 0 });
      reveals.forEach(function (r) { rio.observe(r); });
    }

    /* count-up numbers in the about copy */
    var counters = $$(".count");
    if (counters.length && !reduceMotion && "IntersectionObserver" in window) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var el = entry.target;
          var target = parseInt(el.getAttribute("data-count"), 10) || 0;
          var suffix = el.getAttribute("data-suffix") || "";
          var start = performance.now();
          function tick(now) {
            var t = Math.min(1, (now - start) / 900);
            var value = Math.round(target * (1 - Math.pow(1 - t, 3)));
            el.textContent = value + suffix;
            if (t < 1) requestAnimationFrame(tick);
          }
          el.textContent = "0" + suffix;
          requestAnimationFrame(tick);
          cio.unobserve(el);
        });
      }, { threshold: 0.6 });
      counters.forEach(function (c) { cio.observe(c); });
    }

    /* hero role typewriter */
    var roleEl = $("#roleTextInner");
    var roles = CONFIG.roles || [];
    if (roleEl && roles.length > 1 && !reduceMotion) {
      var idx = 0, char = roles[0].length, deleting = false;
      (function loop() {
        var word = roles[idx];
        if (!deleting) {
          char++;
          if (char >= word.length) {
            char = word.length;
            deleting = true;
            return setTimeout(loop, 2400);
          }
        } else {
          char -= 2;
          if (char <= 0) {
            char = 0;
            deleting = false;
            idx = (idx + 1) % roles.length;
          }
        }
        roleEl.textContent = roles[idx].slice(0, Math.max(0, char));
        setTimeout(loop, deleting ? 26 : 58);
      })();
    }
  }

  /* ------------------------------------------------------------------ */
  /* deployment pipeline: a slow walk through the stages                  */
  /* ------------------------------------------------------------------ */

  function initPipeline() {
    var stages = $$(".stage");
    var fill = $("#pipelineFill");
    if (!stages.length) return;
    var step = 0;
    function paint() {
      stages.forEach(function (s, i) {
        s.classList.toggle("on", i <= step);
        s.classList.toggle("live", i === step);
      });
      if (fill) fill.style.width = (stages.length > 1 ? (step / (stages.length - 1)) * 100 : 100) + "%";
    }
    paint();
    if (reduceMotion) {
      step = stages.length - 1;
      paint();
      return;
    }
    var started = false;
    function run() {
      if (started) return;
      started = true;
      setInterval(function () {
        step = (step + 1) % stages.length;
        paint();
      }, 1900);
    }
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) { if (e.isIntersecting) run(); });
      }, { threshold: 0.4 });
      io.observe($("#pipeline"));
    } else {
      run();
    }
  }

  /* ------------------------------------------------------------------ */
  /* the full-page scene                                                  */
  /* ------------------------------------------------------------------ */

  var stage = $("#projectStage");
  var stageHost = $("#ps3Stage");
  var sceneHost = $("#ps3Scene");
  var kickEl = $("#ps3Kick");
  var titleEl = $("#ps3Title");
  var subEl = $("#ps3Sub");
  var legendEl = $("#ps3Legend");
  var hintEl = $("#ps3Hint");
  var liveEl = $("#ps3Live");
  var sheet = $("#ps3Sheet");
  var sheetIc = $("#ps3SheetIc");
  var sheetName = $("#ps3SheetName");
  var sheetSub = $("#ps3SheetSub");
  var sheetD = $("#ps3SheetD");
  var sheetLinks = $("#ps3SheetLinks");
  var nodesPanel = $("#ps3Nodes");
  var nodesList = $("#ps3NodesList");
  var scenBar = $("#ps3Scenarios");
  var caption = $("#ps3Caption");
  var captionText = $("#ps3CaptionText");
  var captionBar = $("#ps3CaptionBar");
  var timeline = $("#ps3Timeline");
  var hudReq = $("#hudReq");
  var hudBlocked = $("#hudBlocked");
  var hudP95 = $("#hudP95");
  var hudInst = $("#hudInst");
  var hudCost = $("#hudCost");
  var quizEl = $("#ps3Quiz");
  var quizCount = $("#ps3QuizCount");
  var quizScore = $("#ps3QuizScore");
  var quizText = $("#ps3QuizText");
  var quizHint = $("#ps3QuizHint");
  var quizVerdict = $("#ps3QuizVerdict");
  var quizLabel = $("#ps3QuizLabel");
  var quizWhy = $("#ps3QuizWhy");
  var quizNext = $("#ps3QuizNext");
  var challengeBtn = null;
  var deployBtn = null;
  var quiz = { on: false, list: [], i: 0, score: 0, answered: false, missed: [], restart: false };
  var hudState = { req: 0, blocked: 0, p95: 0, inst: 0, cost: 0 };
  var hudTarget = { rps: 0, blocked: 0, p95: 0, inst: 0, cost: 0 };
  var clockPrev = 0;

  var viewer = null;
  var currentScene = null;
  var lastFocus = null;
  var hintTimer = null;
  var captionTimer = null;
  var activeScenario = null;
  var currentRun = null;

  function openScene(key, nodeId, runId) {
    if (!stage || !data) return;
    var scene = data.scenes[key];
    if (!scene) return;
    if (quiz.on) stopQuiz();

    currentScene = scene;
    lastFocus = document.activeElement;

    kickEl.textContent = scene.kicker || "";
    titleEl.textContent = scene.title || "";
    subEl.textContent = scene.sub || "";

    buildLegend(scene);
    buildNodeList(scene);
    buildScenarios(scene);
    quiz.on = false;
    quiz.answered = false;
    if (quizEl) { quizEl.hidden = true; quizEl.classList.remove("on"); }
    hideSheet();
    closeNodeList();
    hideCaption();

    if (viewer) viewer.destroy();
    stage.hidden = false;
    document.body.classList.add("scene-open");

    viewer = new S.Viewer(sceneHost, scene, data.icons, {
      mode: "full",
      onPick: showSheet,
      onClear: hideSheet,
      onCaption: showCaption,
      onHud: handleHud,
      onStep: handleStep,
      onScenarioEnd: endScenario,
      onScenarioHold: holdRun,
      onQuizPick: answerQuiz
    });
    viewer.start();

    stage.classList.add("on");

    requestAnimationFrame(function () {
      viewer.resize();
      if (nodeId) viewer.pick(nodeId);
      var closeBtn = stage.querySelector("[data-close]");
      if (closeBtn) closeBtn.focus({ preventScroll: true });
    });

    hintEl.textContent = window.innerWidth <= 860
      ? "drag to orbit · pinch to zoom · tap a node"
      : "drag to orbit · scroll to zoom · click a node";
    hintEl.classList.remove("off");
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { hintEl.classList.add("off"); }, 7000);

    if (window.history && window.history.replaceState && scene.slug) {
      var hash = "#project-" + scene.slug + (nodeId ? "/" + nodeId : "");
      try { window.history.replaceState(null, "", hash); } catch (err) { /* file:// */ }
    }

    if (runId) {
      var runBtn = scenBar && scenBar.querySelector(
        runId === "deploy" ? '[data-mode="deploy"]' : '[data-scn="' + runId + '"]'
      );
      if (runBtn) setTimeout(function () { runBtn.click(); }, 80);
    }
  }

  function closeScene() {
    if (!stage || stage.hidden) return;
    stopQuiz();
    stopScenario();
    stage.classList.remove("on");
    document.body.classList.remove("scene-open");
    hideSheet();
    closeNodeList();
    if (viewer) {
      viewer.destroy();
      viewer = null;
    }
    hideCaption();
    if (stageHost) stageHost.classList.remove("scn");
    currentScene = null;
    setTimeout(function () {
      if (!stage.classList.contains("on")) {
        stage.hidden = true;
        sceneHost.innerHTML = "";
      }
    }, 240);
    if (window.history && window.history.replaceState) {
      try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (err) { /* ignore */ }
    }
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  /* the project page plays without hunting for full screen */
  function buildPageModes(scene, host, v) {
    var bar = $("#pageModes");
    if (!bar || !v) return;
    var html = "";
    (scene.scenarios || []).forEach(function (sc) {
      html += '<button type="button" class="pm-btn" data-run="' + S.esc(sc.id) + '" title="' +
        S.esc(sc.summary || sc.label) + '">' + S.esc(sc.label) + "</button>";
    });
    if ((scene.challenges || []).length) {
      html += '<button type="button" class="pm-btn" data-mode="quiz" title="' +
        S.esc(scene.challenges.length + " incidents. Click the node you would check first.") + '">' +
        S.esc(scene.challengeLabel || "On-call challenge") + "</button>";
    }
    if (scene.deploy) {
      html += '<button type="button" class="pm-btn" data-mode="deploy" title="Watch a commit go through the pipeline.">' +
        S.esc(scene.deploy.label || "Deploy to production") + "</button>";
    }
    if (!html) return;
    bar.innerHTML = html;
    $$(".pm-btn", bar).forEach(function (btn) {
      btn.addEventListener("click", function () {
        var mode = btn.getAttribute("data-mode");
        var run = btn.getAttribute("data-run");
        if (mode === "quiz") {
          if (quiz.on && quiz.btn === btn) { stopQuiz(); return; }
          startQuiz({
            viewer: v,
            ui: quizUIRefs("page"),
            stageHost: host.closest(".scene-frame"),
            btn: btn,
            list: scene.challenges || []
          });
          var anchor = $("#pageModes") || $("#pageQuiz");
          if (anchor) {
            var top = window.scrollY + anchor.getBoundingClientRect().top - 84;
            window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
          }
          return;
        }
        if (mode === "deploy") { openScene(scene.id, null, "deploy"); return; }
        if (run) openScene(scene.id, null, run);
      });
    });
  }

  function buildScenarios(scene) {
    if (!scenBar) return;
    var list = scene.scenarios || [];
    var html = list.map(function (sc) {
      return '<button type="button" class="ps3-scn" data-scn="' + S.esc(sc.id) + '" title="' +
        S.esc(sc.summary || sc.label) + '"><i aria-hidden="true"></i>' + S.esc(sc.label) + "</button>";
    }).join("");
    if ((scene.challenges || []).length) {
      html += '<button type="button" class="ps3-scn ps3-mode" data-mode="quiz" title="' +
        S.esc(scene.challenges.length + " incidents. Click the node you would check first.") +
        '"><i aria-hidden="true"></i>' + S.esc(scene.challengeLabel || "On-call challenge") + "</button>";
    }
    if (scene.deploy) {
      html += '<button type="button" class="ps3-scn ps3-mode" data-mode="deploy" title="' +
        S.esc("Watch a commit go through the pipeline and the globe change with it.") +
        '"><i aria-hidden="true"></i>' + S.esc(scene.deploy.label || "Deploy to production") + "</button>";
    }
    scenBar.innerHTML = html;

    $$(".ps3-scn", scenBar).forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!viewer) return;
        var mode = btn.getAttribute("data-mode");
        if (mode === "quiz") { toggleQuiz(); return; }
        if (mode === "deploy") { toggleDeploy(); return; }
        var id = btn.getAttribute("data-scn");
        if (activeScenario === id) {
          stopScenario();
          return;
        }
        var scn = (scene.scenarios || []).filter(function (s) { return s.id === id; })[0];
        if (!scn) return;
        playRun(scn, btn);
        /* keep the pressed button in view on a narrow screen */
        if (scenBar.scrollWidth > scenBar.clientWidth) {
          scenBar.scrollTo({ left: Math.max(0, btn.offsetLeft - 24), behavior: "smooth" });
        }
      });
    });
    challengeBtn = scenBar.querySelector('[data-mode="quiz"]');
    deployBtn = scenBar.querySelector('[data-mode="deploy"]');
  }

  /* one path for a scenario and for the deploy run */
  function playRun(scn, btn) {
    if (!viewer) return;
    stopQuiz();
    currentRun = scn;
    activeScenario = scn.id;
    $$(".ps3-scn", scenBar).forEach(function (b) { b.classList.toggle("on", b === btn); });
    if (viewer.sel) viewer.clear();
    resetHud();
    buildTimeline(scn);
    if (stageHost) stageHost.classList.add("scn");
    viewer.playScenario(scn);
    startCaptionClock();
  }

  function showCaption(text, step, scn) {
    if (!caption) return;
    if (text == null) { hideCaption(); return; }
    caption.classList.add("on");
    if (captionText) captionText.textContent = text;
  }

  function hideCaption() {
    if (caption) caption.classList.remove("on");
    if (captionBar) captionBar.style.width = "0%";
    if (timeline) { timeline.innerHTML = ""; timeline.classList.remove("has-stages"); }
    if (caption) caption.classList.remove("staged");
    if (captionTimer) { clearInterval(captionTimer); captionTimer = null; }
  }

  function startCaptionClock() {
    if (captionTimer) clearInterval(captionTimer);
    clockPrev = performance.now();
    captionTimer = setInterval(tickClock, 90);
  }

  function tickClock() {
    if (!viewer || !viewer.scenario) return;
    var now = performance.now();
    var dt = Math.min(0.6, (now - clockPrev) / 1000);
    clockPrev = now;
    var scn = viewer.scenario;
    var end = scn.duration || 8000;
    var t = now - viewer.scnT0;
    if (captionBar) captionBar.style.width = Math.min(100, (t / end) * 100).toFixed(1) + "%";
    hudState.req += hudTarget.rps * dt;
    var k = Math.min(1, dt * 5);
    hudState.blocked += (hudTarget.blocked - hudState.blocked) * k;
    hudState.p95 += (hudTarget.p95 - hudState.p95) * k;
    hudState.inst += (hudTarget.inst - hudState.inst) * k;
    hudState.cost += (hudTarget.cost - hudState.cost) * k;
    renderHud();
  }

  function renderHud() {
    if (hudReq) hudReq.textContent = Math.round(hudState.req).toLocaleString("en-US");
    if (hudBlocked) hudBlocked.textContent = Math.round(hudState.blocked * 100) + "%";
    if (hudP95) hudP95.textContent = Math.round(hudState.p95) + " ms";
    if (hudInst) hudInst.textContent = String(Math.round(hudState.inst));
    if (hudCost) hudCost.textContent = "$" + Math.round(hudState.cost).toLocaleString("en-US");
  }

  function handleHud(values) {
    if (!values) {
      hudTarget = { rps: 0, blocked: 0, p95: 0, inst: 0, cost: 0 };
      return;
    }
    hudTarget.rps = values.rps || 0;
    hudTarget.blocked = values.blocked || 0;
    hudTarget.p95 = values.p95 || 0;
    hudTarget.inst = values.instances || 0;
    hudTarget.cost = values.cost || 0;
  }

  function resetHud() {
    hudState = { req: 0, blocked: 0, p95: 0, inst: 0, cost: 0 };
    hudTarget = { rps: 0, blocked: 0, p95: 0, inst: 0, cost: 0 };
    renderHud();
  }

  function buildTimeline(scn) {
    if (!timeline) return;
    var steps = scn.steps || [];
    var stages = scn.stages;
    var html = "";
    if (stages && stages.length) {
      for (var j = 0; j < stages.length; j++) {
        html += '<span class="tl-tick tl-stage"><em>' + S.esc(stages[j]) + "</em></span>";
      }
    } else {
      for (var i = 0; i < steps.length; i++) html += '<span class="tl-tick"></span>';
    }
    timeline.innerHTML = html + (stages ? '<i class="tl-commit" aria-hidden="true"></i>' : "");
    timeline.classList.toggle("has-stages", !!stages);
    if (caption) caption.classList.toggle("staged", !!(stages && stages.length));
    moveCommit(0);
  }

  function moveCommit(index) {
    if (!timeline) return;
    var dot = timeline.querySelector(".tl-commit");
    if (!dot) return;
    var ticks = timeline.querySelectorAll(".tl-tick");
    if (!ticks.length) return;
    var at = ticks[Math.max(0, Math.min(ticks.length - 1, index))];
    dot.style.left = (at.offsetLeft + at.offsetWidth / 2) + "px";
    dot.classList.toggle("on", index >= 0);
  }

  function handleStep(index) {
    if (!timeline) return;
    var at = index;
    if (currentRun && currentRun.stages && currentRun.steps && currentRun.steps[index]) {
      at = currentRun.stages.indexOf(currentRun.steps[index].stage);
      if (at < 0) at = index;
    }
    var ticks = timeline.querySelectorAll(".tl-tick");
    Array.prototype.forEach.call(ticks, function (el, i) {
      el.classList.toggle("on", i === at);
      el.classList.toggle("done", at >= 0 && i < at);
    });
    moveCommit(at);
  }

  function stopScenario() {
    activeScenario = null;
    currentRun = null;
    if (stageHost) stageHost.classList.remove("scn");
    if (scenBar) $$(".ps3-scn", scenBar).forEach(function (b) { b.classList.remove("on"); });
    if (viewer) viewer.stopScenario();
    hideCaption();
    resetHud();
    handleStep(-1);
  }

  function endScenario() {
    activeScenario = null;
    currentRun = null;
    if (stageHost) stageHost.classList.remove("scn");
    if (scenBar) $$(".ps3-scn", scenBar).forEach(function (b) { b.classList.remove("on"); });
    hideCaption();
    resetHud();
    handleStep(-1);
  }

  /* ---------------- on-call challenge ---------------- */

  /* the same run drives the full-screen overlay and the project page:
     whoever starts it passes its own viewer and its own panel */
  var overlayQuizUI = null;

  function quizUIRefs(prefix) {
    return {
      root: $("#" + prefix + "Quiz"),
      count: $("#" + prefix + "QuizCount"),
      score: $("#" + prefix + "QuizScore"),
      text: $("#" + prefix + "QuizText"),
      hint: $("#" + prefix + "QuizHint"),
      verdict: $("#" + prefix + "QuizVerdict"),
      label: $("#" + prefix + "QuizLabel"),
      why: $("#" + prefix + "QuizWhy"),
      next: $("#" + prefix + "QuizNext")
    };
  }

  function startQuiz(cfg) {
    if (!cfg || !cfg.viewer) return;
    var list = cfg.list || [];
    if (!list.length) return;
    if (quiz.on) stopQuiz();
    if (activeScenario) stopScenario();
    quiz.on = true;
    quiz.viewer = cfg.viewer;
    quiz.ui = cfg.ui;
    quiz.stageHost = cfg.stageHost || null;
    quiz.btn = cfg.btn || null;
    quiz.cfg = cfg;
    quiz.list = list.slice();
    quiz.i = 0;
    quiz.score = 0;
    quiz.answered = false;
    quiz.missed = [];
    quiz.restart = false;
    quiz.viewer.quiz = true;
    if (quiz.viewer.sel) quiz.viewer.clear();
    quiz.viewer.reset();
    quiz.viewer.fitChips();
    if (quiz.stageHost) quiz.stageHost.classList.add("quiz");
    if (quiz.btn) quiz.btn.classList.add("on");
    if (quiz.ui.next) quiz.ui.next.onclick = nextQuiz;
    renderQuiz();
  }

  function toggleQuiz() {
    if (quiz.on) { stopQuiz(); return; }
    if (!currentScene || !viewer) return;
    startQuiz({
      viewer: viewer,
      ui: overlayQuizUI || (overlayQuizUI = quizUIRefs("ps3")),
      stageHost: stageHost,
      btn: challengeBtn,
      list: currentScene.challenges || []
    });
  }

  function renderQuiz() {
    var ui = quiz.ui;
    if (!ui || !ui.root) return;
    var total = quiz.list.length;
    var ch = quiz.list[quiz.i];
    quiz.restart = false;
    ui.root.hidden = false;
    ui.root.classList.add("on");
    ui.count.textContent = "Incident " + (quiz.i + 1) + " of " + total;
    ui.score.textContent = quiz.score + " of " + total;
    ui.text.textContent = ch.q;
    ui.hint.hidden = false;
    ui.hint.textContent = window.innerWidth <= 860
      ? "Tap the node you would check first."
      : "Click the node you would check first.";
    ui.verdict.hidden = true;
    ui.next.hidden = true;
    if (quiz.stageHost) quiz.stageHost.classList.remove("vd-ok", "vd-part", "vd-bad");
    if (quiz.viewer) quiz.viewer.clearVerdicts();
  }

  function answerQuiz(id) {
    if (!quiz.on || quiz.answered || !quiz.viewer) return;
    var ch = quiz.list[quiz.i];
    if (!ch) return;
    var ui = quiz.ui;
    var right = (ch.answer || []).indexOf(id) >= 0;
    var part = (ch.partial || []).indexOf(id) >= 0;
    var verdict = right ? "ok" : (part ? "part" : "bad");
    quiz.answered = true;
    if (right) quiz.score += 1;
    else quiz.missed.push(ch.missed || ch.q);
    quiz.viewer.markVerdict(id, verdict, ch.answer);
    if (quiz.stageHost) {
      quiz.stageHost.classList.remove("vd-ok", "vd-part", "vd-bad");
      quiz.stageHost.classList.add("vd-" + verdict);
    }
    ui.label.textContent = right ? "Right" : (part ? "Partly right" : "Not the first place I would look");
    ui.label.className = "q-label " + verdict;
    ui.why.textContent = right ? ch.why : (part ? ch.whyPart : ch.whyWrong);
    ui.verdict.hidden = false;
    ui.hint.hidden = true;
    ui.next.hidden = false;
    ui.next.textContent = quiz.i + 1 < quiz.list.length ? "Next incident" : "See the score";
    ui.score.textContent = quiz.score + " of " + quiz.list.length;
    if (liveEl) liveEl.textContent = ui.label.textContent + ". " + ui.why.textContent;
  }

  function nextQuiz() {
    if (!quiz.on) return;
    if (quiz.restart) {
      var cfg = quiz.cfg;
      stopQuiz();
      if (cfg) startQuiz(cfg);
      return;
    }
    if (!quiz.answered) return;
    quiz.i += 1;
    quiz.answered = false;
    if (quiz.i >= quiz.list.length) { renderQuizResult(); return; }
    renderQuiz();
  }

  function renderQuizResult() {
    var ui = quiz.ui;
    var total = quiz.list.length;
    quiz.restart = true;
    ui.count.textContent = "Finished";
    ui.score.textContent = quiz.score + " of " + total;
    ui.text.textContent = quiz.score === total
      ? "Every incident, first try. That is the shift done."
      : (total - quiz.score) + " missed: " + quiz.missed.join("; ") + ".";
    ui.hint.hidden = true;
    ui.label.textContent = "Score";
    ui.label.className = "q-label";
    ui.why.textContent = "Press restart for a fresh run, or close this.";
    ui.verdict.hidden = false;
    ui.next.hidden = false;
    ui.next.textContent = "Restart";
    if (liveEl) liveEl.textContent = "Score: " + quiz.score + " of " + total + ". " + ui.text.textContent;
  }

  function stopQuiz() {
    quiz.on = false;
    quiz.answered = false;
    quiz.restart = false;
    if (quiz.viewer) { quiz.viewer.quiz = false; quiz.viewer.clearVerdicts(); }
    if (quiz.ui && quiz.ui.root) { quiz.ui.root.hidden = true; quiz.ui.root.classList.remove("on"); }
    if (quiz.btn) quiz.btn.classList.remove("on");
    if (quiz.stageHost) quiz.stageHost.classList.remove("quiz", "vd-ok", "vd-part", "vd-bad");
    quiz.viewer = null;
    quiz.ui = null;
    quiz.stageHost = null;
    quiz.btn = null;
    quiz.cfg = null;
  }

  /* ---------------- deploy run ---------------- */

  function toggleDeploy() {
    if (!currentScene || !currentScene.deploy || !viewer) return;
    if (activeScenario === "__deploy") { stopScenario(); return; }
    var run = currentScene.deploy;
    run.id = "__deploy";
    playRun(run, deployBtn);
  }

  /* the deploy run settles into its new steady state instead of ending */
  function holdRun(scn) {
    if (captionBar) captionBar.style.width = "100%";
    if (liveEl && captionText) liveEl.textContent = captionText.textContent;
  }

  function buildLegend(scene) {
    if (!legendEl) return;
    var flows = (scene.flows || []).filter(function (f) { return f.label; });
    legendEl.innerHTML = flows.map(function (f, i) {
      return '<button type="button" class="ps3-key' + (i === 0 ? " on" : "") + '" data-flow="' + f.id +
        '" style="color:' + S.esc(f.c) + '"><i aria-hidden="true"></i><span>' + S.esc(f.label) + "</span></button>";
    }).join("");
    stageHost.removeAttribute("data-focus");
    if (flows.length) stageHost.setAttribute("data-focus", flows[0].id);

    $$(".ps3-key", legendEl).forEach(function (key) {
      key.addEventListener("click", function () {
        var id = key.getAttribute("data-flow");
        var wasOn = key.classList.contains("on");
        $$(".ps3-key", legendEl).forEach(function (k) { k.classList.remove("on"); });
        if (wasOn) {
          stageHost.removeAttribute("data-focus");
          return;
        }
        key.classList.add("on");
        stageHost.setAttribute("data-focus", id);
      });
    });
  }

  function buildNodeList(scene) {
    if (!nodesList) return;
    nodesList.innerHTML = (scene.nodes || []).filter(function (n) { return !n.hidden; }).map(function (n) {
      return '<button type="button" class="ps3-node-btn" data-go="' + S.esc(n.id) + '">' +
        '<i style="background:' + S.esc(n.c) + '" aria-hidden="true"></i>' +
        S.esc(n.t) + "<span>" + S.esc(n.s || "") + "</span></button>";
    }).join("");
    $$("[data-go]", nodesList).forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-go");
        if (viewer) viewer.pick(id);
        if (window.innerWidth <= 860) closeNodeList();
      });
    });
  }

  function closeNodeList() {
    if (!nodesPanel) return;
    nodesPanel.setAttribute("hidden", "");
    var t = stage && stage.querySelector("[data-nodes-toggle]");
    if (t) t.setAttribute("aria-expanded", "false");
  }

  function toggleNodeList() {
    if (!nodesPanel) return;
    var open = nodesPanel.hasAttribute("hidden");
    if (open) nodesPanel.removeAttribute("hidden");
    else nodesPanel.setAttribute("hidden", "");
    var t = stage.querySelector("[data-nodes-toggle]");
    if (t) t.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function showSheet(id) {
    if (!viewer || !currentScene) return;
    var rec = viewer.byId[id];
    if (!rec) return;
    var n = rec.d;

    sheetIc.innerHTML = S.icon(data.icons, n.g, n.c, 38);
    sheetName.textContent = n.t;
    sheetSub.textContent = n.s || "";
    sheetD.textContent = n.detail || "";

    var ids = viewer.neighbours(id);
    sheetLinks.innerHTML = ids.map(function (oid) {
      var other = viewer.byId[oid];
      if (!other) return "";
      return '<button type="button" class="ps3-link" data-go="' + S.esc(oid) + '"><i style="background:' +
        S.esc(other.d.c) + '" aria-hidden="true"></i>' + S.esc(other.d.t) + "</button>";
    }).join("") || '<span class="ps3-link" style="cursor:default">No direct links</span>';

    $$("[data-go]", sheetLinks).forEach(function (b) {
      b.addEventListener("click", function () { viewer.pick(b.getAttribute("data-go")); });
    });

    sheet.classList.add("on");
    if (liveEl) liveEl.textContent = n.t + (n.s ? ", " + n.s : "") + ". " + (n.detail || "");
    if (nodesList) {
      $$(".ps3-node-btn", nodesList).forEach(function (b) {
        b.classList.toggle("sel", b.getAttribute("data-go") === id);
      });
    }
  }

  function hideSheet() {
    if (sheet) sheet.classList.remove("on");
  }

  function initStageControls() {
    if (!stage) return;

    stage.addEventListener("click", function (e) {
      if (e.target.closest("[data-close]")) {
        closeScene();
        return;
      }
      if (e.target.closest("[data-nodes-toggle]")) {
        toggleNodeList();
        return;
      }
      var zoomBtn = e.target.closest("[data-zoom]");
      if (zoomBtn) {
        e.stopPropagation();
        if (!viewer) return;
        var mode = zoomBtn.getAttribute("data-zoom");
        if (mode === "in") viewer.zoomTo(viewer.zoomT * 1.28);
        else if (mode === "out") viewer.zoomTo(viewer.zoomT / 1.28);
        else viewer.reset();
      }
    });

    var sheetX = $("#ps3SheetX");
    if (sheetX) sheetX.addEventListener("click", function () { if (viewer) viewer.clear(); });


    document.addEventListener("keydown", function (e) {
      if (!viewer || !stage || stage.hidden) return;
      if (e.key === "Escape") {
        if (nodesPanel && !nodesPanel.hasAttribute("hidden")) {
          closeNodeList();
        } else if (viewer.sel) {
          viewer.clear();
        } else {
          closeScene();
        }
        e.preventDefault();
        return;
      }
      if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
      if (e.key === "+" || e.key === "=") viewer.zoomTo(viewer.zoomT * 1.2);
      else if (e.key === "-" || e.key === "_") viewer.zoomTo(viewer.zoomT / 1.2);
      else if (e.key === "ArrowLeft") { viewer.touched = true; viewer.yawT -= 0.12; }
      else if (e.key === "ArrowRight") { viewer.touched = true; viewer.yawT += 0.12; }
      else if (e.key === "ArrowUp") { viewer.touched = true; viewer.pitchT = S.clamp(viewer.pitchT + 0.08, -1.34, 1.34); }
      else if (e.key === "ArrowDown") { viewer.touched = true; viewer.pitchT = S.clamp(viewer.pitchT - 0.08, -1.34, 1.34); }
    });

    window.addEventListener("resize", function () {
      if (viewer) viewer.resize();
    });
  }

  /* ------------------------------------------------------------------ */
  /* project cards and inline diagrams                                    */
  /* ------------------------------------------------------------------ */

  function initCards() {
    $$(".pcard").forEach(function (card) {
      var scene = card.getAttribute("data-scene");
      card.addEventListener("click", function (e) {
        if (e.target.closest("a")) return;      /* links inside the card win */
        openScene(scene);
      });
      card.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openScene(scene);
        }
      });
      /* pointer tilt, desktop only */
      if (reduceMotion) return;
      card.addEventListener("mousemove", function (e) {
        if (window.innerWidth < 900) return;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty("--rx", (-py * 4.2).toFixed(2) + "deg");
        card.style.setProperty("--ry", (px * 6.4).toFixed(2) + "deg");
        card.style.setProperty("--mx", (e.clientX - r.left) + "px");
        card.style.setProperty("--my", (e.clientY - r.top) + "px");
      });
      card.addEventListener("mouseleave", function () {
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      });
    });

    $$(".scene-host[data-scene]").forEach(function (host) {
      var scene = data.scenes[host.getAttribute("data-scene")];
      if (!scene) return;
      var v = new S.Viewer(host, scene, data.icons, {
        mode: "inline",
        onOpen: function (nodeId) { openScene(scene.id, nodeId); },
        onQuizPick: answerQuiz
      });
      v.observe();
      if (host.id === "projectScene") buildPageModes(scene, host, v);
    });

    $$(".holo[data-scene]").forEach(function (host) {
      var scene = data.scenes[host.getAttribute("data-scene")];
      if (!scene) return;
      var v = new S.Viewer(host, scene, data.icons, { mode: "mini" });
      v.observe();
    });

    var openBtn = $("#openSceneBtn");
    if (openBtn) {
      openBtn.addEventListener("click", function () {
        openScene(openBtn.getAttribute("data-scene"));
      });
    }

    $$(".node-item[data-node]").forEach(function (b) {
      b.addEventListener("click", function () {
        openScene(b.getAttribute("data-scene"), b.getAttribute("data-node"));
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* deep links: #project-hybrid, #project-web/ec2, #node-rds             */
  /* ------------------------------------------------------------------ */

  function initDeepLink() {
    var hash = window.location.hash || "";
    var m = /#project-([a-z0-9_-]+)(?:\/([a-z0-9_-]+))?/i.exec(hash);
    if (m && data) {
      var key = null;
      Object.keys(data.scenes).forEach(function (k) {
        if (data.scenes[k].slug === m[1]) key = k;
      });
      if (key) {
        setTimeout(function () { openScene(key, m[2] || null); }, 260);
        return;
      }
    }
    var n = /#node-([a-z0-9_-]+)/i.exec(hash);
    if (n) {
      var host = $(".scene-host[data-scene]");
      if (host) setTimeout(function () { openScene(host.getAttribute("data-scene"), n[1]); }, 260);
    }
  }

  /* ------------------------------------------------------------------ */
  /* contact form                                                         */
  /* ------------------------------------------------------------------ */

  function initContact() {
    var form = $("#contactForm");
    if (!form) return;
    var status = $("#formStatus");
    var labels = CONFIG.form || {};

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var payload = {
        name: (form.elements.name || {}).value || "",
        email: (form.elements.email || {}).value || "",
        message: (form.elements.message || {}).value || ""
      };
      payload.name = payload.name.trim();
      payload.email = payload.email.trim();
      payload.message = payload.message.trim();

      $$(".field", form).forEach(function (f) { f.classList.remove("invalid"); });
      var bad = [];
      if (!payload.name) bad.push("name");
      if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(payload.email)) bad.push("email");
      if (!payload.message) bad.push("message");
      if (bad.length) {
        bad.forEach(function (name) {
          var input = form.elements[name];
          if (input && input.closest(".field")) input.closest(".field").classList.add("invalid");
        });
        if (status) {
          status.textContent = "Fill in your name, a real email address and a message.";
          status.className = "form-status err";
        }
        return;
      }

      var button = form.querySelector('button[type="submit"]');
      var original = button ? button.textContent : "";

      if (form.getAttribute("data-static") === "true") {
        var to = CONFIG.contact_email || "";
        var subject = "Freelance inquiry from " + payload.name;
        var body = payload.message + "\n\n— " + payload.name + " (" + payload.email + ")";
        window.location.href = "mailto:" + to +
          "?subject=" + encodeURIComponent(subject) +
          "&body=" + encodeURIComponent(body);
        if (status) {
          status.textContent = "Opening your email app with the message filled in.";
          status.className = "form-status ok";
        }
        return;
      }
      if (button) { button.disabled = true; button.textContent = labels.sending || "Sending..."; }
      if (status) { status.textContent = ""; status.className = "form-status"; }

      fetch(form.getAttribute("action") || "/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, body: body }; });
      }).then(function (result) {
        if (result.ok && result.body.ok) {
          form.reset();
          if (status) {
            status.textContent = labels.success || "Thanks — your message is in.";
            status.className = "form-status ok";
          }
        } else {
          var msg = labels.error || "That did not go through.";
          if (result.body && result.body.errors) msg = Object.keys(result.body.errors).map(function (k) { return result.body.errors[k]; }).join(" ");
          if (result.body && result.body.error) msg = result.body.error;
          if (status) { status.textContent = msg; status.className = "form-status err"; }
        }
      }).catch(function () {
        if (status) {
          status.textContent = labels.error || "That did not go through.";
          status.className = "form-status err";
        }
      }).then(function () {
        if (button) { button.disabled = false; button.textContent = original; }
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /* boot                                                                 */
  /* ------------------------------------------------------------------ */

  function boot() {
    initHeader();
    initPipeline();
    initStageControls();
    initContact();

    var inline = document.getElementById("scene-data");
    var load;
    if (inline) {
      load = new Promise(function (resolve, reject) {
        try { resolve(JSON.parse(inline.textContent)); } catch (err) { reject(err); }
      });
    } else {
      load = fetch("/api/scenes", { headers: { Accept: "application/json" } })
        .then(function (res) { return res.json(); });
    }

    load
      .then(function (payload) {
        data = payload;
        initCards();
        initDeepLink();
      })
      .catch(function (err) {
        $$(".scene-host").forEach(function (host) {
          host.innerHTML = '<p class="scene-fallback">The diagram could not load. Every node is listed on the project pages.</p>';
        });
        if (window.console) console.warn("scene data failed to load", err);
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
