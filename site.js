(() => {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  const header = document.querySelector(".site-header");
  const hero = document.querySelector(".hero");
  if (header && hero) {
    new IntersectionObserver(entries => {
      header.classList.toggle("is-scrolled", !entries[0].isIntersecting);
    }, { rootMargin: "-70px 0px 0px" }).observe(hero);
  }
  const links = [...document.querySelectorAll(".primary-nav a")];
  const targets = links.map(link => document.querySelector(link.getAttribute("href"))).filter(Boolean);
  const active = new Set();
  const update = entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) active.add(entry.target);
      else active.delete(entry.target);
    }
    const section = targets.find(target => active.has(target));
    links.forEach(link => {
      if (section && link.getAttribute("href") === "#" + section.id) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  };
  const observer = new IntersectionObserver(update, { rootMargin: "-15% 0px -65% 0px" });
  targets.forEach(target => observer.observe(target));
})();
