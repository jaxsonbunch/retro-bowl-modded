const nav = document.getElementById("nav");
const toggle = document.getElementById("nav-toggle");

function setOpen(open) {
  nav.classList.toggle("open", open);
  toggle.setAttribute("aria-expanded", String(open));
}

toggle.addEventListener("click", () => setOpen(!nav.classList.contains("open")));
document.addEventListener("click", (event) => {
  if (!nav.contains(event.target)) setOpen(false);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setOpen(false);
});
matchMedia("(min-width: 721px)").addEventListener("change", (event) => event.matches && setOpen(false));
