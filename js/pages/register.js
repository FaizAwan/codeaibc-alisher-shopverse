// Registration & demo page: create a real shop account (server) or start the
// 14-day demo with sample data. Same card styling as the login screen.
import { auth } from "../auth.js";
import { h, toast } from "../ui.js";

export function renderRegister(root, onSuccess) {
  root.innerHTML = "";
  const demoFirst = location.hash.includes("demo=1");
  const shopName = h("input", { id: "rg-shop", type: "text", autocomplete: "organization", required: true });
  const name = h("input", { id: "rg-name", type: "text", autocomplete: "name", required: true });
  const email = h("input", { id: "rg-email", type: "email", autocomplete: "email", required: true });
  const pass = h("input", { id: "rg-pass", type: "password", autocomplete: "new-password", required: true });
  const err = h("p", { class: "form-error", id: "rg-error", role: "alert" });
  const submit = h("button", { type: "submit", class: "btn btn-primary btn-block" }, "Create my shop account");
  const demoBtn = h("button", { type: "button", class: "btn btn-block" }, "Start free 14-day demo");

  const form = h("form", { novalidate: true },
    h("div", { class: "field" }, h("label", { for: "rg-shop" }, "Shop name"), shopName),
    h("div", { class: "field" }, h("label", { for: "rg-name" }, "Your full name"), name),
    h("div", { class: "field" }, h("label", { for: "rg-email" }, "Email (login)"), email),
    h("div", { class: "field" }, h("label", { for: "rg-pass" }, "Password (min 8 characters)"), pass),
    err,
    submit,
    h("div", { style: "height:.5rem" }),
    demoBtn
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
    const res = await auth.register({
      shopName: shopName.value.trim(),
      name: name.value.trim(),
      email: email.value.trim(),
      password: pass.value,
    });
    submit.disabled = false;
    submit.classList.remove("is-loading");
    if (!res.ok) {
      err.textContent = res.errors
        ? Object.values(res.errors).join(" ")
        : res.offline
          ? "Cannot reach the server. Registration needs the API running (npm start in /server). The local demo logins still work."
          : res.error;
      return;
    }
    toast(`Welcome, ${res.user.name}! Your 14-day trial has started.`, "success");
    onSuccess();
  });

  demoBtn.addEventListener("click", async () => {
    err.textContent = "";
    demoBtn.disabled = true;
    demoBtn.classList.add("is-loading");
    const res = await auth.startDemo();
    demoBtn.disabled = false;
    demoBtn.classList.remove("is-loading");
    if (!res.ok) {
      err.textContent = res.offline
        ? "Cannot reach the server. The demo account needs the API running (npm start in /server)."
        : res.error;
      return;
    }
    toast(`Demo started — ${res.days} days, full features, sample data.`, "success");
    onSuccess();
  });

  root.appendChild(
    h("main", { class: "login-card" },
      h("div", { class: "brand brand-lg" },
        h("span", { class: "brand-mark" }, h("i", { "data-lucide": "store" })),
        h("div", {}, h("h1", {}, "Get started"), h("p", { class: "muted" }, "Create your shop or try RSMS free"))
      ),
      form,
      h("p", { class: "muted small", style: "text-align:center" },
        "Already have an account? ", h("a", { href: "#/login" }, "Sign in"))
    )
  );
  if (demoFirst) demoBtn.focus();
}