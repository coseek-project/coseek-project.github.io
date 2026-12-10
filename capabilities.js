(() => {
  "use strict";

  const scenes = {
    reasoning: {
      file: "scenario-intermittent", label: "Persistent regional beliefs",
      steps: [
        { time: 0, label: "Organize observations", title: "Organize evidence across time, space, and robots.", text: "Observations arrive from different robots, viewpoints, and times. Persistent TSRs associate this evidence with stable regional identities." },
        { time: 3, label: "Preserve evidence roles", title: "Preserve what each type of evidence means.", text: "Scene context provides regional priors, far-field cues support prospective regions, and unsuccessful search provides negative evidence. These components are maintained separately." },
        { time: 7.5, label: "Refine search priorities", title: "Revise regional beliefs as evidence evolves.", text: "Retained components support recursive belief updates and asynchronous integration when communication becomes available, continually refining regional search priorities." },
      ],
    },
    communication: {
      file: "scenario-complementary", label: "Intermittent communication",
      steps: [
        { time: 0, label: "Retain information", title: "Retain the local team view.", text: "Robots continue with their local search states and previously received teammate information." },
        { time: 2.5, label: "Reason locally", title: "Update regional priorities independently.", text: "Each robot maintains its own regional beliefs as new observations become available." },
        { time: 8.5, label: "Spread search effort", title: "Direct search effort toward different regions.", text: "Belief-guided assignment and available teammate commitments support complementary search without continuous synchronization." },
      ],
    },
    membership: {
      file: "scenario-team", label: "Changing team",
      steps: [
        { time: 0, label: "Search independently", title: "Search from persistent local states.", text: "Each robot maintains regional evidence while searching a different part of the environment." },
        { time: 7.5, label: "A teammate joins", title: "Bring a new teammate into the search.", text: "A joining robot can obtain accumulated regional search information through available communication." },
        { time: 10, label: "Continue searching", title: "Continue as team membership changes.", text: "When a robot leaves or stops, the remaining robots continue searching from their retained states and local observations." },
      ],
    },
  };
  const urls = new Map();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mayAutoplay = () => !reduceMotion.matches && !navigator.connection?.saveData;
  const formatTime = seconds => {
    const value = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
  };

  function sourceUrl(file) {
    const path = "assets/project/" + file + ".mp4";
    if (!urls.has(path)) {
      urls.set(path, fetch(path).then(response => {
        if (!response.ok) throw new Error("Video unavailable");
        return response.blob();
      }).then(blob => URL.createObjectURL(blob)).catch(() => path));
    }
    return urls.get(path);
  }

  function createPlayer(root) {
    const video = root.querySelector("video");
    const controls = root.querySelector(".capability-controls");
    const play = root.querySelector(".capability-play");
    const replay = root.querySelector(".capability-replay");
    const seek = root.querySelector(".capability-seek");
    const time = root.querySelector(".capability-time");
    const fullscreen = root.querySelector(".capability-fullscreen");
    const steps = root.querySelector(".capability-steps");
    const title = root.querySelector(".capability-caption h3");
    const caption = root.querySelector(".capability-caption p");
    const index = root.querySelector(".capability-caption-index");
    const sceneLabel = root.querySelector(".capability-scene-label");
    let key = root.dataset.capability === "reasoning" ? "reasoning" : "communication";
    let preparedKey = null;
    let pending = null;
    let version = 0;
    let manualPause = false;
    let visible = false;

    const sync = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 12;
      seek.max = duration;
      seek.value = video.currentTime;
      seek.style.setProperty("--progress", (video.currentTime / duration * 100) + "%");
      time.textContent = formatTime(video.currentTime) + " / " + formatTime(duration);
      const playing = !video.paused && !video.ended;
      play.textContent = playing ? "Pause" : "Play";
      play.setAttribute("aria-label", (playing ? "Pause " : "Play ") + scenes[key].label.toLowerCase());
      const current = scenes[key].steps.reduce((last, step, i) => step.time <= video.currentTime + .03 ? i : last, 0);
      const step = scenes[key].steps[current];
      title.textContent = step.title;
      caption.textContent = step.text;
      index.textContent = String(current + 1).padStart(2, "0");
      [...steps.children].forEach((button, i) => {
        if (i === current) button.setAttribute("aria-current", "step");
        else button.removeAttribute("aria-current");
      });
    };

    function prepare() {
      if (preparedKey === key) return pending;
      preparedKey = key;
      const loadVersion = ++version;
      const file = scenes[key].file;
      pending = sourceUrl(file).then(url => {
        if (loadVersion !== version) return false;
        video.src = url;
        video.load();
        return true;
      });
      return pending;
    }

    async function startPlayback(onlyWhenVisible = false) {
      const selected = key;
      const ready = await prepare();
      if (ready && key === selected && !manualPause && (!onlyWhenVisible || (visible && !document.hidden))) video.play().catch(() => {});
    }

    async function jumpTo(position) {
      manualPause = false;
      const selected = key;
      await prepare();
      if (key !== selected) return;
      const jump = () => {
        if (key !== selected) return;
        video.currentTime = position;
        sync();
      };
      if (Number.isFinite(video.duration)) jump();
      else video.addEventListener("loadedmetadata", jump, { once: true });
      video.play().catch(() => {});
    }

    function renderSteps() {
      steps.replaceChildren();
      scenes[key].steps.forEach((step, i) => {
        const button = document.createElement("button");
        button.type = "button";
        const number = document.createElement("span");
        number.textContent = String(i + 1).padStart(2, "0");
        button.append(number, document.createTextNode(step.label));
        button.addEventListener("click", () => jumpTo(step.time));
        steps.append(button);
      });
    }

    function select(next) {
      if (next === key) return;
      video.pause();
      key = next;
      manualPause = false;
      video.removeAttribute("src");
      video.querySelector("source").src = "assets/project/" + scenes[key].file + ".mp4";
      video.poster = "assets/project/" + scenes[key].file + ".jpg";
      video.setAttribute("aria-label", scenes[key].label);
      sceneLabel.textContent = scenes[key].label;
      video.load();
      renderSteps();
      sync();
      startPlayback();
    }

    play.addEventListener("click", () => {
      if (!video.paused) { manualPause = true; video.pause(); }
      else { manualPause = false; startPlayback(); }
    });
    replay.addEventListener("click", () => jumpTo(0));
    seek.addEventListener("input", () => {
      if (Number.isFinite(video.duration)) { video.currentTime = Number(seek.value); sync(); }
    });
    fullscreen.addEventListener("click", () => {
      if (document.fullscreenElement === root) document.exitFullscreen();
      else if (root.requestFullscreen && document.fullscreenEnabled) root.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
      else video.webkitEnterFullscreen?.();
    });
    if (!root.requestFullscreen && !video.webkitEnterFullscreen) fullscreen.hidden = true;
    root.addEventListener("fullscreenchange", () => {
      fullscreen.textContent = document.fullscreenElement === root ? "×" : "⤢";
      fullscreen.setAttribute("aria-label", document.fullscreenElement === root ? "Exit full screen" : "Full screen");
    });
    for (const event of ["timeupdate", "loadedmetadata", "play", "pause", "seeked", "emptied"]) video.addEventListener(event, sync);
    video.addEventListener("error", () => { video.controls = true; });
    video.controls = false;
    controls.hidden = false;
    renderSteps();
    sync();

    if ("IntersectionObserver" in window) {
      const warmup = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        prepare();
        warmup.disconnect();
      }, { rootMargin: "400px 0px" });
      warmup.observe(video);
      const observer = new IntersectionObserver(entries => {
        visible = entries[0].isIntersecting && entries[0].intersectionRatio >= .25;
        if (!visible) video.pause();
        else if (!manualPause && mayAutoplay()) startPlayback(true);
      }, { threshold: [0, .25] });
      observer.observe(video);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) video.pause();
      else if (visible && !manualPause && mayAutoplay()) startPlayback(true);
    });
    return { select };
  }

  document.addEventListener("play", event => {
    if (!(event.target instanceof HTMLVideoElement)) return;
    document.querySelectorAll("video").forEach(video => {
      if (video !== event.target && !video.paused) video.pause();
    });
  }, true);

  document.querySelectorAll("[data-capability]").forEach(root => {
    const player = createPlayer(root);
    if (root.dataset.capability !== "coordination") return;
    const tablist = root.previousElementSibling;
    const tabs = [...tablist.querySelectorAll("[role=tab]")];
    tablist.hidden = false;
    function activate(tab) {
      tabs.forEach(button => {
        const active = button === tab;
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });
      root.setAttribute("aria-labelledby", tab.id);
      const membership = tab.dataset.scene === "membership";
      const note = root.parentElement.querySelector(".coordination-note");
      note.replaceChildren();
      const strong = document.createElement("strong");
      strong.textContent = membership ? "Search knowledge remains useful. " : "Local decisions, complementary effort. ";
      note.append(strong, document.createTextNode(membership
        ? "A new teammate can reuse exchanged regional evidence. The remaining robots keep searching as members leave or stop."
        : "Regional beliefs guide where to search, while available teammate assignments help reduce redundant task choices."));
      player.select(tab.dataset.scene);
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => activate(tab));
      tab.addEventListener("keydown", event => {
        let target;
        if (event.key === "ArrowRight") target = tabs[(i + 1) % tabs.length];
        if (event.key === "ArrowLeft") target = tabs[(i - 1 + tabs.length) % tabs.length];
        if (event.key === "Home") target = tabs[0];
        if (event.key === "End") target = tabs[tabs.length - 1];
        if (target) { event.preventDefault(); target.focus(); activate(target); }
      });
    });
  });
})();
