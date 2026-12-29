// Registration & demo page. Two modes, same form and same theme:
//  - "shop":  create a real shop account (14-day trial, then subscription).
//  - "demo":  create a private demo shop with sample data, full features, 14 days.
// Every visitor registers with their own name, shop name, email and password,
// so no shared demo credentials exist.
import { auth } from "../auth.js";
import { h, toast } from "../ui.js";

export function renderRegister(root, onSuccess) {
  root.innerHTML = "";
  const demoFirst = location.hash.includes("demo=1");
  const mode = { demo: demoFirst };

  const shopName = h("input", { id: "rg-shop", type: "text", autocomplete: "organization", required: true });
  const name = h("input", { id: "rg-name", type: "text", autocomplete: "name", required: true });
  const email = h("input", { id: "rg-email", type: "email", autocomplete: "email", required: true });
  const pass = h("input", { id: "rg-pass", type: "password", autocomplete: "new-password", required: true });
  const err = h("p", { class: "form-error", id: "rg-error", role: "alert" });
  const submit = h("button", { type: "submit", class: "btn btn-primary btn-block" },
    demoFirst ? "Start my free 14-day demo" : "Create my shop account");
  const switchBtn = h("button", { type: "button", class: "btn btn-block" });

  function paintMode() {
    submit.textContent = mode.demo ? "Start my free 14-day demo" : "Create my shop account";
    switchBtn.textContent = mode.demo
      ? "I want a full shop account instead"
      : "Start free 14-day demo instead";
    subtitle.textContent = mode.demo
      ? "Your own private demo shop with sample data — every feature included"
      : "Create your shop or try RSMS free";
  }
  const subtitle = h("p", { class: "muted" }, "");

  switchBtn.addEventListener("click", () => {
    mode.demo = !mode.demo;
    err.textContent = "";
    paintMode();
  });

  const form = h("form", { novalidate: true },
    h("div", { class: "field" }, h("label", { for: "rg-shop" }, "Shop name"), shopName),
    h("div", { class: "field" }, h("label", { for: "rg-name" }, "Your full name"), name),
    h("div", { class: "field" }, h("label", { for: "rg-email" }, "Email (login)"), email),
    h("div", { class: "field" }, h("label", { for: "rg-pass" }, "Password (min 8 characters)"), pass),
    err,
    submit,
    h("div", { style: "height:.5rem" }),
    switchBtn
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    if (!shopName.value.trim()) return (err.textContent = "Shop name is required");
    if (!name.value.trim()) return (err.textContent = "Your name is required");
    if (!/^\S+@\S+\.\S+$/.test(email.value.trim())) return (err.textContent = "Enter a valid email address");
    if (pass.value.length < 8) return (err.textContent = "Password must be at least 8 characters");

    submit.disabled = true;
    submit.classList.add("is-loading");
    const data = {
      shopName: shopName.value.trim(),
      name: name.value.trim(),
      email: email.value.trim(),
      password: pass.value,
    };
    const res = mode.demo ? await auth.startDemo(data) : await auth.register(data);
    submit.disabled = false;
    submit.classList.remove("is-loading");
    if (!res.ok) {
      err.textContent = res.errors
        ? Object.values(res.errors).join(" ")
        : res.offline
          ? "Cannot reach the server. Accounts are created securely on the server — start it with npm start in /server."
          : res.error;
      return;
    }
    toast(mode.demo
      ? `Demo started — 14 days, full features, sample data. Welcome, ${res.user.name}!`
      : `Welcome, ${res.user.name}! Your 14-day trial has started.`, "success");
    onSuccess();
  });

  root.appendChild(
    h("main", { class: "login-card" },
      h("div", { class: "brand brand-lg" },
        h("span", { class: "brand-mark" }, h("i", { "data-lucide": "store" })),
        h("div", {}, h("h1", {}, "Get started"), subtitle)
      ),
      form,
      h("p", { class: "muted small", style: "text-align:center" },
        "Already have an account? ", h("a", { href: "#/login" }, "Sign in"))
    )
  );
  paintMode();
  if (demoFirst) shopName.focus();
}