(() => {
  "use strict";

  const sections = {
    field: "real-world",
    outdoor: "outdoor",
    indoor: "indoor",
    compare: "comparison",
  };
  const { groups, videos } = window.COSEEK_CATALOG;
  const media = new Map(window.COSEEK_MEDIA.map(item => [item.id, item]));
  const gallery = document.querySelector("#gallery");
  const figureDialog = document.querySelector("#figure-dialog");
  const method = document.querySelector("#method-video");
  const methodControls = document.querySelector(".method-controls");
  const methodTimeline = document.querySelector(".method-timeline");
  const methodChapters = [...methodTimeline.querySelectorAll("[data-time]")];
  const methodPlay = document.querySelector("#method-play");
  const methodSeek = document.querySelector("#method-seek");
  const methodTime = document.querySelector("#method-time");
  const methodFullscreen = document.querySelector("#method-fullscreen");
  let activeExperiment = null;
  let methodScrubbing = false;
  let methodStarted = false;
  let methodPausedByUser = false;
  let methodInView = false;
  let methodAutoplayTimer;
  let prepared = null;
  let prepareTimer;
  const visiblePreviews = new Set();
  const preparePreview = new Map();

  function clearPrepared() {
    const previous = prepared;
    prepared = null;
    previous?.cancel();
  }

  function warmPreview(target) {
    if (prepared?.target === target || navigator.connection?.saveData || document.hidden) return;
    if ([...document.querySelectorAll("video")].some(video => !video.paused)) return;
    clearPrepared();
    const preview = preparePreview.get(target)();
    if (preview) prepared = { target, ...preview };
  }

  function takePrepared(target) {
    if (prepared?.target !== target) {
      clearPrepared();
      return null;
    }
    const video = prepared.video;
    prepared = null;
    return video;
  }

  const previewObserver = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.intersectionRatio >= 0.15) visiblePreviews.add(entry.target);
      else visiblePreviews.delete(entry.target);
    }
    clearTimeout(prepareTimer);
    prepareTimer = setTimeout(() => {
      let nearest;
      let distance = Infinity;
      for (const target of visiblePreviews) {
        if (target === method ? methodStarted : !target.querySelector(".card-media")) continue;
        const bounds = target.getBoundingClientRect();
        const gap = Math.abs(bounds.top + bounds.height / 2 - window.innerHeight / 2);
        if (gap >= distance) continue;
        nearest = target;
        distance = gap;
      }
      if (nearest) warmPreview(nearest);
      else clearPrepared();
    }, 420);
  }, { threshold: 0.15 }) : null;

  function registerPreview(target, trigger, prepare) {
    preparePreview.set(target, prepare);
    previewObserver?.observe(target);
    trigger.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") warmPreview(target);
    });
    trigger.addEventListener("focus", () => warmPreview(target));
  }

  function releaseExperiment() {
    const previous = activeExperiment;
    activeExperiment = null;
    previous?.release();
  }

  function releaseMethod() {
    if (!methodStarted) return;
    const position = method.currentTime;
    methodStarted = false;
    method.pause();
    method.removeAttribute("src");
    method.preload = "none";
    method.load();
    method.currentTime = position;
  }

  function el(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content) element.textContent = content;
    return element;
  }

  function time(seconds) {
    const total = Math.max(0, Math.floor(seconds || 0));
    return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
  }

  function mediaPath(video, type, web = false) {
    const folder = video.group === "compare" ? "assets/project" : "assets";
    const base = folder + "/" + video.id;
    const path = base + "." + type;
    if (type !== "mp4") return path;
    const { bytes, webBytes } = media.get(video.id);
    return web && webBytes ? base + ".web.mp4?v=" + webBytes : path + "?v=" + bytes;
  }

  function appendDescription(container, video) {
    if (!video.scene) {
      container.append(el("p", "", video.detail));
      if (video.meta) container.append(el("p", "card-meta", video.meta));
      return;
    }

    const sizeLabel = { field: "Site size", indoor: "Scene area" }[video.group] ?? "Map size";
    const fields = [
      ["Scene type", video.scene],
      [sizeLabel, video.size],
      ["Target class", video.target],
    ];
    const facts = el("dl", "scene-facts");
    for (const [label, value] of fields) {
      const row = el("div");
      row.append(el("dt", "", label), el("dd", "", value));
      facts.append(row);
    }
    container.append(facts);
    if (video.note) container.append(el("p", "dynamic-note", video.note));
  }

  function openFullscreen(video) {
    if (video.requestFullscreen && document.fullscreenEnabled) video.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.();
  }

  function playbackFeedback(player, status) {
    let timer;
    let failed = false;
    let startupTimer;
    let download;
    let localSource;
    let retried = false;
    let firstFrameReady = false;
    const cancelStartup = () => {
      clearTimeout(startupTimer);
      startupTimer = undefined;
      download?.abort();
      download = undefined;
    };
    const show = message => {
      clearTimeout(timer);
      status.textContent = message;
      status.hidden = false;
    };
    const clear = () => {
      clearTimeout(timer);
      status.hidden = true;
    };
    const failure = message => {
      failed = true;
      show(message);
    };
    const wait = () => {
      show(player.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ? "Loading video…" : "Buffering…");
      timer = setTimeout(() => show("Connection is slow. Try Original MP4."), 6500);
      if (!firstFrameReady && player.readyState < HTMLMediaElement.HAVE_CURRENT_DATA && startupTimer === undefined && !retried) {
        startupTimer = setTimeout(retryStartup, 3000);
      }
    };
    async function retryStartup() {
      startupTimer = undefined;
      if (player.paused || player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA || navigator.connection?.saveData) return;
      const source = player.currentSrc || player.src;
      if (!source || !source.startsWith(location.origin + "/")) return;
      retried = true;
      const request = new AbortController();
      download = request;
      const timeout = setTimeout(() => request.abort(), 15000);
      try {
        // Retry a stalled range request using a regular download of the same web video.
        const response = await fetch(source, { signal: request.signal });
        const size = Number(response.headers.get("Content-Length"));
        if (!response.ok || response.status !== 200 || !size || size > 8_000_000) {
          request.abort();
          return;
        }
        const file = await response.blob();
        if (request.signal.aborted || player.paused || player.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return;
        const position = player.currentTime;
        localSource = URL.createObjectURL(file);
        player.src = localSource;
        player.currentTime = position;
        start();
      } catch {
        // The native request remains active until either copy is ready to play.
      } finally {
        clearTimeout(timeout);
        if (download === request) download = undefined;
      }
    }
    player.addEventListener("waiting", wait);
    player.addEventListener("loadeddata", () => {
      firstFrameReady = true;
      cancelStartup();
    });
    for (const event of ["playing", "ended"]) player.addEventListener(event, clear);
    player.addEventListener("pause", () => {
      cancelStartup();
      if (!failed) clear();
    });
    player.addEventListener("emptied", () => {
      if (player.src === localSource) return;
      cancelStartup();
      if (localSource) URL.revokeObjectURL(localSource);
      localSource = undefined;
      retried = false;
      firstFrameReady = false;
      if (!player.paused) wait();
    });
    player.addEventListener("error", () => failure("Could not load the video. Try Original MP4."));
    function start() {
      failed = false;
      wait();
      player.play().catch(error => {
        if (error.name === "NotAllowedError") failure("Press Play to start the video.");
        else if (error.name !== "AbortError") failure("Could not play the video. Try Original MP4.");
      });
    }
    return start;
  }

  function playExperiment(info, surface, options, state) {
    const warmed = takePrepared(surface);
    const player = warmed && !warmed.error ? warmed : el("video", "card-video");
    player.controls = true;
    player.playsInline = true;
    player.muted = true;
    player.preload = "auto";
    const button = surface.querySelector(".card-media");
    const preview = button.querySelector("img");
    const cover = el("img", "card-video-cover");
    cover.alt = "";
    cover.src = preview.currentSrc || preview.src || preview.dataset.lazySrc;
    player.poster = cover.src;
    player.setAttribute("aria-label", info.title);

    const fullscreen = el("button", "plain-button card-fullscreen", "⤢");
    fullscreen.type = "button";
    fullscreen.setAttribute("aria-label", "Full screen: " + info.title);
    fullscreen.title = "Full screen";
    fullscreen.disabled = true;
    const updateFullscreenButton = () => {
      const expanded = surface.matches(":fullscreen") || surface.classList.contains("card-expanded");
      const action = expanded ? "Exit full screen" : "Full screen";
      fullscreen.title = action;
      fullscreen.textContent = expanded ? "×" : "⤢";
      fullscreen.setAttribute("aria-label", action + ": " + info.title);
    };
    const closeExpanded = () => {
      surface.classList.remove("card-expanded");
      updateFullscreenButton();
    };
    fullscreen.addEventListener("click", async () => {
      if (surface.matches(":fullscreen")) {
        await document.exitFullscreen();
        return;
      }
      if (surface.classList.contains("card-expanded")) {
        closeExpanded();
        return;
      }
      try {
        await surface.requestFullscreen();
      } catch {
        surface.classList.add("card-expanded");
        updateFullscreenButton();
      }
    });
    const listeners = new AbortController();
    surface.addEventListener("fullscreenchange", updateFullscreenButton, { signal: listeners.signal });
    surface.addEventListener("keydown", event => {
      if (event.key === "Escape" && surface.classList.contains("card-expanded")) closeExpanded();
    }, { signal: listeners.signal });

    const loading = el("span", "inline-video-status");
    loading.setAttribute("role", "status");
    const start = playbackFeedback(player, loading);
    const openFile = el("a", "", "Original MP4");
    openFile.href = mediaPath(info, "mp4");
    openFile.target = "_blank";
    openFile.rel = "noopener";
    const label = el("label", "", "Playback speed");
    const speed = el("select");
    for (const rate of [0.5, 1, 1.5, 2]) {
      const option = el("option", "", rate + "×");
      option.value = rate;
      option.selected = rate === state.rate;
      speed.append(option);
    }
    speed.addEventListener("change", () => {
      player.defaultPlaybackRate = Number(speed.value);
      player.playbackRate = player.defaultPlaybackRate;
    });
    label.append(speed);
    options.append(label, openFile);
    options.hidden = false;

    releaseExperiment();
    releaseMethod();
    activeExperiment = { player, release() {
      state.position = player.ended ? 0 : player.currentTime;
      state.rate = player.playbackRate;
      player.pause();
      player.removeAttribute("src");
      player.load();
      listeners.abort();
      closeExpanded();
      surface.replaceChildren(button);
      options.replaceChildren();
      options.hidden = true;
    } };
    surface.replaceChildren(player, cover, fullscreen, loading);
    player.focus({ preventScroll: true });

    fullscreen.disabled = player.readyState < HTMLMediaElement.HAVE_METADATA;
    player.addEventListener("loadedmetadata", () => { fullscreen.disabled = false; }, { once: true });
    player.addEventListener("playing", () => { cover.hidden = true; });
    player.addEventListener("emptied", () => { cover.hidden = false; });

    if (!player.src) player.src = mediaPath(info, "mp4", true);
    if (state.position) player.currentTime = state.position;
    player.defaultPlaybackRate = state.rate;
    player.playbackRate = state.rate;
    start();
  }

  function makeCard(video) {
    const title = video.title;
    const article = el("article", video.featured ? "card card-featured" : "card");
    article.id = video.id;
    const surface = el("div", "media-surface");
    const options = el("div", "player-options");
    options.hidden = true;
    const button = el("button", "card-media");
    button.type = "button";
    button.setAttribute("aria-label", "Play " + title);

    const image = el("img");
    image.decoding = "async";
    image.alt = "";
    const { duration } = media.get(video.id);
    const poster = mediaPath(video, "webp");
    if (video.group === "field") {
      image.loading = "lazy";
      image.addEventListener("error", () => { image.src = mediaPath(video, "jpg"); }, { once: true });
      image.src = poster;
    } else {
      image.dataset.lazySrc = poster;
    }
    const triangle = el("span", "play-icon");
    triangle.setAttribute("aria-hidden", "true");
    button.append(image, triangle, el("span", "card-duration", time(duration)));
    surface.append(button);
    const state = { position: 0, rate: 1 };
    button.addEventListener("click", () => playExperiment(video, surface, options, state));
    registerPreview(surface, button, () => {
      if (!surface.querySelector(".card-media")) return null;
      const player = el("video", "card-video");
      player.preload = "metadata";
      player.src = mediaPath(video, "mp4", true);
      return { video: player, cancel() {
        player.removeAttribute("src");
        player.load();
      } };
    });

    const copy = el("div", "card-copy");
    copy.append(el("h4", "", title));
    appendDescription(copy, video);
    article.append(surface, copy, options);
    return article;
  }

  for (const [group, id] of Object.entries(sections)) {
    const { name, description, conditions } = groups[group];
    const section = el("section", "trial-group");
    section.id = id;
    const head = el("header", "trial-head");
    const heading = el("h3", "", name);
    heading.id = id + "-heading";
    section.setAttribute("aria-labelledby", heading.id);
    head.append(
      heading,
      el("p", "trial-summary", description),
      el("p", "conditions", conditions)
    );
    const cards = el("div", "cards");
    for (const video of videos) {
      if (video.group !== group) continue;
      cards.append(makeCard(video));
    }
    section.append(head);
    if (group === "field") {
      section.append(document.querySelector("#field-setup").content.cloneNode(true));
    }
    section.append(cards);
    gallery.append(section);
  }

  document.querySelector("#expand-figure").addEventListener("click", () => {
    const image = figureDialog.querySelector("template");
    if (image) image.replaceWith(image.content);
    figureDialog.showModal();
  });
  figureDialog.addEventListener("click", event => {
    if (event.target === figureDialog) figureDialog.close();
  });

  function showMethodProgress(position, duration) {
    methodTime.textContent = time(position) + " / " + time(duration);
    methodTimeline.style.setProperty("--progress", Math.min(100, (position / duration) * 100) + "%");
  }

  function syncMethod() {
    const playing = !method.paused && !method.ended;
    methodPlay.textContent = playing ? "Pause" : method.ended ? "Replay" : "Play";
    const duration = Number.isFinite(method.duration) ? method.duration : Number(methodSeek.max);
    methodSeek.max = duration;
    if (!methodScrubbing) {
      methodSeek.value = method.currentTime;
      showMethodProgress(method.currentTime, duration);
    }
    const chapter = methodChapters.findLast(button => Number(button.dataset.time) <= method.currentTime + 0.02);
    for (const button of methodChapters) {
      if (button === chapter) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
  }

  for (const name of ["loadedmetadata", "timeupdate", "seeked", "play", "pause", "ended"]) {
    method.addEventListener(name, syncMethod);
  }
  const startMethod = playbackFeedback(method, document.querySelector("#method-status"));
  function playMethod() {
    releaseExperiment();
    takePrepared(method);
    if (method.error) {
      const position = method.currentTime;
      method.load();
      method.currentTime = position;
    }
    startMethod();
  }

  function updateMethodAutoplay() {
    clearTimeout(methodAutoplayTimer);
    if (!methodInView || document.hidden) {
      if (!method.paused) method.pause();
      return;
    }
    if (methodPausedByUser || navigator.connection?.saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    methodAutoplayTimer = setTimeout(() => {
      if (methodPausedByUser || document.hidden || !method.paused) return;
      const otherVideoPlaying = [...document.querySelectorAll("video")].some(video => video !== method && !video.paused);
      if (!otherVideoPlaying) playMethod();
    }, 350);
  }

  if ("IntersectionObserver" in window) {
    const methodObserver = new IntersectionObserver(entries => {
      methodInView = entries.at(-1).intersectionRatio >= 0.45;
      updateMethodAutoplay();
    }, { threshold: 0.45 });
    methodObserver.observe(method);
    document.addEventListener("visibilitychange", updateMethodAutoplay);
  }

  registerPreview(method, methodPlay, () => {
    if (methodStarted) return null;
    method.preload = "metadata";
    method.load();
    return { video: method, cancel() {
      method.preload = "none";
      method.load();
    } };
  });
  for (const button of methodChapters) {
    button.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") warmPreview(method);
    });
    button.addEventListener("focus", () => warmPreview(method));
  }
  document.addEventListener("play", event => {
    const video = event.target;
    if (!(video instanceof HTMLVideoElement) || video.paused) return;
    if (activeExperiment?.player !== video) releaseExperiment();
    if (prepared?.video === video) prepared = null;
    else clearPrepared();
    if (video === method) methodStarted = true;
    else releaseMethod();
  }, true);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearPrepared();
  });
  methodPlay.addEventListener("click", () => {
    methodPausedByUser = !method.paused;
    if (methodPausedByUser) {
      clearTimeout(methodAutoplayTimer);
      method.pause();
    } else {
      if (method.ended) method.currentTime = 0;
      playMethod();
    }
  });
  methodSeek.addEventListener("input", () => {
    methodScrubbing = true;
    showMethodProgress(Number(methodSeek.value), Number(methodSeek.max));
  });
  methodSeek.addEventListener("change", () => {
    methodScrubbing = false;
    if (Number.isFinite(method.duration)) method.currentTime = Number(methodSeek.value);
  });
  for (const event of ["pointercancel", "blur"]) {
    methodSeek.addEventListener(event, () => {
      if (!methodScrubbing) return;
      methodScrubbing = false;
      syncMethod();
    });
  }
  for (const button of methodChapters) {
    button.addEventListener("click", () => {
      method.currentTime = Number(button.dataset.time);
      if (!methodPausedByUser && (!methodStarted || method.readyState === HTMLMediaElement.HAVE_NOTHING)) playMethod();
      syncMethod();
    });
  }
  methodFullscreen.addEventListener("click", () => openFullscreen(method));
  if (!method.requestFullscreen && !method.webkitEnterFullscreen) methodFullscreen.hidden = true;
  method.controls = false;
  methodControls.hidden = false;
  methodSeek.disabled = true;
  method.addEventListener("emptied", () => { methodSeek.disabled = true; });
  method.addEventListener("loadedmetadata", () => { methodSeek.disabled = false; });
  syncMethod();

  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ behavior: "instant" });
  }
})();
