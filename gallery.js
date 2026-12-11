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
    if (type === "jpg" && (video.group === "outdoor" || video.group === "indoor")) {
      return path + "?v=elapsed-free";
    }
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

  function playbackFeedback(player, status, fallback) {
    let timer;
    let failed = false;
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
      timer = setTimeout(() => show("Connection is slow. " + fallback), 6500);
    };
    player.addEventListener("waiting", wait);
    for (const event of ["playing", "ended"]) player.addEventListener(event, clear);
    player.addEventListener("pause", () => { if (!failed) clear(); });
    player.addEventListener("error", () => failure("Could not load the video. " + fallback));
    return () => {
      failed = false;
      wait();
      player.play().catch(error => {
        if (error.name === "NotAllowedError") failure("Press Play to start the video.");
        else if (error.name !== "AbortError") failure("Could not play the video. " + fallback);
      });
    };
  }

  function bindBandwidth(button, player, normal, compact, play) {
    button.addEventListener("click", () => {
      const useCompact = button.getAttribute("aria-pressed") !== "true";
      const position = player.currentTime;
      button.setAttribute("aria-pressed", String(useCompact));
      player.src = useCompact ? compact : normal;
      player.currentTime = position;
      play();
    });
  }

  function playExperiment(info, surface, options) {
    const player = el("video", "card-video");
    player.controls = true;
    player.playsInline = true;
    player.muted = true;
    player.preload = "auto";
    const preview = surface.querySelector("img");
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
    surface.addEventListener("fullscreenchange", updateFullscreenButton);
    surface.addEventListener("keydown", event => {
      if (event.key === "Escape" && surface.classList.contains("card-expanded")) closeExpanded();
    });

    const loading = el("span", "inline-video-status");
    loading.setAttribute("role", "status");
    const bandwidth = info.group === "field";
    const start = playbackFeedback(player, loading, bandwidth ? "Try Low bandwidth or Original MP4." : "Try Original MP4.");
    const openFile = el("a", "", "Original MP4");
    openFile.href = mediaPath(info, "mp4");
    openFile.target = "_blank";
    openFile.rel = "noopener";
    const label = el("label", "", "Playback speed");
    const speed = el("select");
    for (const rate of [0.5, 1, 1.5, 2]) {
      const option = el("option", "", rate + "×");
      option.value = rate;
      option.selected = rate === 1;
      speed.append(option);
    }
    speed.addEventListener("change", () => {
      player.defaultPlaybackRate = Number(speed.value);
      player.playbackRate = player.defaultPlaybackRate;
    });
    label.append(speed);
    options.append(label);
    if (bandwidth) {
      const button = el("button", "bandwidth-toggle", "Low bandwidth");
      button.type = "button";
      button.setAttribute("aria-pressed", "false");
      bindBandwidth(button, player, mediaPath(info, "mp4", true), mediaPath(info, "compact.mp4"), start);
      options.append(button);
    }
    options.append(openFile);
    options.hidden = false;

    activeExperiment?.pause();
    activeExperiment = player;
    surface.replaceChildren(player, cover, fullscreen, loading);
    player.focus({ preventScroll: true });

    player.addEventListener("loadedmetadata", () => { fullscreen.disabled = false; }, { once: true });
    player.addEventListener("loadeddata", () => { cover.hidden = true; });
    player.addEventListener("playing", () => { cover.hidden = true; });
    player.addEventListener("emptied", () => { cover.hidden = false; });
    player.addEventListener("play", () => {
      if (activeExperiment !== player) activeExperiment?.pause();
      activeExperiment = player;
      method.pause();
    });

    player.src = mediaPath(info, "mp4", true);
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
    const { duration, poster } = media.get(video.id);
    if (poster) image.src = poster;
    else image.dataset.lazySrc = mediaPath(video, "jpg");
    const triangle = el("span", "play-icon");
    triangle.setAttribute("aria-hidden", "true");
    button.append(image, triangle, el("span", "card-duration", time(duration)));
    surface.append(button);
    button.addEventListener("click", () => playExperiment(video, surface, options), { once: true });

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
  const playMethod = playbackFeedback(method, document.querySelector("#method-status"), "Try Low bandwidth or Original MP4.");
  bindBandwidth(document.querySelector("#method-bandwidth"), method, method.querySelector("source").src,
    "assets/project/method-v3.compact.mp4", playMethod);
  methodPlay.addEventListener("click", () => {
    if (!method.paused) method.pause();
    else {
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
      if (method.readyState === HTMLMediaElement.HAVE_NOTHING) playMethod();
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
