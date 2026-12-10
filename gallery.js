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
  let pendingExperiment = null;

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

  function mediaPath(video, type) {
    const folder = video.group === "compare" ? "assets/project" : "assets";
    const path = folder + "/" + video.id + "." + type;
    if (type === "jpg" && (video.group === "outdoor" || video.group === "indoor")) {
      return path + "?v=elapsed-free";
    }
    return type === "mp4" ? path + "?v=" + media.get(video.id).bytes : path;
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

  async function seekableUrl(source) {
    // A complete local Blob gives the browser a seekable source even when the host ignores byte ranges.
    const response = await fetch(source);
    if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
      throw new Error("Video request failed");
    }
    const file = await response.blob();
    if (!file.size) throw new Error("Empty video");
    return URL.createObjectURL(file.slice(0, file.size, "video/mp4"));
  }

  function openFullscreen(video) {
    if (video.requestFullscreen && document.fullscreenEnabled) video.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.();
  }

  async function playExperiment(info, surface, options) {
    const player = el("video", "card-video");
    player.controls = true;
    player.playsInline = true;
    player.muted = true;
    player.preload = "auto";
    player.poster = mediaPath(info, "jpg");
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

    const loading = el("span", "inline-video-status", "Loading video…");
    loading.setAttribute("role", "status");
    const source = mediaPath(info, "mp4");
    const openFile = el("a", "", "Open MP4");
    openFile.href = source;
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
    speed.addEventListener("change", () => { player.playbackRate = Number(speed.value); });
    label.append(speed);
    options.append(label, openFile);
    options.hidden = false;

    pendingExperiment = player;
    surface.replaceChildren(player, fullscreen, loading);
    player.focus({ preventScroll: true });

    player.addEventListener("loadedmetadata", () => { fullscreen.disabled = false; }, { once: true });
    player.addEventListener("loadeddata", () => { loading.hidden = true; }, { once: true });
    player.addEventListener("error", () => {
      loading.textContent = "Could not play this video";
      loading.hidden = false;
    });
    player.addEventListener("play", () => {
      if (activeExperiment !== player) activeExperiment?.pause();
      activeExperiment = player;
      method.pause();
    });

    player.src = await seekableUrl(source).catch(() => source);
    if (pendingExperiment === player) player.play().catch(() => { loading.hidden = !player.error; });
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
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = "";
    image.src = mediaPath(video, "jpg");
    const triangle = el("span", "play-icon");
    triangle.setAttribute("aria-hidden", "true");
    const duration = media.get(video.id).duration;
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

  document.querySelector("#expand-figure").addEventListener("click", () => figureDialog.showModal());
  figureDialog.addEventListener("click", event => {
    if (event.target === figureDialog) figureDialog.close();
  });

  async function prepareInlineVideo(video) {
    const source = video.querySelector("source").src;
    const url = await seekableUrl(source).catch(() => source);
    if (video.currentTime > 0 || !video.paused) {
      if (url !== source) URL.revokeObjectURL(url);
      return;
    }

    await new Promise(resolve => {
      const finish = () => {
        video.removeEventListener("canplay", finish);
        video.removeEventListener("error", finish);
        resolve();
      };
      video.addEventListener("canplay", finish);
      video.addEventListener("error", finish);
      video.preload = "auto";
      video.src = url;
    });
  }

  function autoplayInlineGroup(target, videos) {
    let ready;
    let visible = false;
    let started = false;
    const preload = () => (ready ??= Promise.all(videos.map(prepareInlineVideo)));

    async function playWhenReady() {
      await preload();
      if (!visible || started) return;
      started = true;
      for (const video of videos) {
        video.muted = true;
        if (!video.error) video.play().catch(() => {});
      }
    }

    if (!("IntersectionObserver" in window)) {
      visible = true;
      playWhenReady();
      return;
    }

    const warmup = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      warmup.disconnect();
      preload();
    }, { rootMargin: "520px 0px" });
    const onscreen = new IntersectionObserver(entries => {
      const entry = entries.at(-1);
      visible = entry.isIntersecting && entry.intersectionRatio >= 0.2;
      if (visible) playWhenReady();
      if (started) onscreen.disconnect();
    }, { threshold: 0.2 });
    warmup.observe(target);
    onscreen.observe(target);
  }

  function syncMethod() {
    const playing = !method.paused && !method.ended;
    methodPlay.textContent = playing ? "Pause" : method.ended ? "Replay" : "Play";
    const duration = Number.isFinite(method.duration) ? method.duration : Number(methodSeek.max);
    methodSeek.max = duration;
    methodSeek.value = method.currentTime;
    methodTime.textContent = time(method.currentTime) + " / " + time(duration);
    methodTimeline.style.setProperty("--progress", Math.min(100, (method.currentTime / duration) * 100) + "%");
    const chapter = methodChapters.findLast(button => Number(button.dataset.time) <= method.currentTime + 0.02);
    for (const button of methodChapters) {
      if (button === chapter) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    }
  }

  for (const name of ["loadedmetadata", "timeupdate", "seeked", "play", "pause", "ended"]) {
    method.addEventListener(name, syncMethod);
  }
  methodPlay.addEventListener("click", () => {
    if (!method.paused) method.pause();
    else {
      if (method.ended) method.currentTime = 0;
      method.play().catch(() => { method.controls = true; });
    }
  });
  methodSeek.addEventListener("input", () => {
    if (Number.isFinite(method.duration)) method.currentTime = Number(methodSeek.value);
  });
  for (const button of methodChapters) {
    button.addEventListener("click", () => {
      method.currentTime = Number(button.dataset.time);
      syncMethod();
    });
  }
  methodFullscreen.addEventListener("click", () => openFullscreen(method));
  if (!method.requestFullscreen && !method.webkitEnterFullscreen) methodFullscreen.hidden = true;
  method.controls = false;
  methodControls.hidden = false;
  const methodInputs = [methodPlay, methodSeek, ...methodChapters];
  methodInputs.forEach(input => { input.disabled = true; });
  method.addEventListener("loadedmetadata", () => {
    methodInputs.forEach(input => { input.disabled = false; });
  }, { once: true });
  autoplayInlineGroup(method, [method]);
  syncMethod();

  if (location.hash) {
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView({ behavior: "instant" });
  }
})();
