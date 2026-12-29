// Login screen: validates input, shows inline errors, calls auth.login (async, server-backed).
// Adds "Create shop account" and "Try free demo" links in the same muted style.
import { auth } from "../auth.js";
import { h, toast } from "../ui.js";

export function renderLogin(root, onSuccess) {
  root.innerHTML = "";
  const emailInput = h("input", { id: "login-email", type: "email", autocomplete: "username", required: true });
  const passInput = h("input", { id: "login-password", type: "password", autocomplete: "current-password", required: true });
  const err = h("p", { class: "form-error", id: "login-error", role: "alert" });
  const submit = h("button", { type: "submit", class: "btn btn-primary btn-block" }, "Sign in");

  const form = h("form", { id: "login-form", novalidate: true },
    h("div", { class: "field" }, h("label", { for: "login-email" }, "Email"), emailInput,
      h("span", { class: "field-error", id: "login-email-error" })),
    h("div", { class: "field" }, h("label", { for: "login-password" }, "Password"), passInput,
      h("span", { class: "field-error", id: "login-password-error" })),
    err,
    submit
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = emailInput.value.trim();
    const password = passInput.value;
    const emailErr = root.querySelector("#login-email-error");
    const passErr = root.querySelector("#login-password-error");
    emailErr.textContent = "";
    passErr.textContent = "";
    err.textContent = "";
    emailInput.removeAttribute("aria-invalid");
    passInput.removeAttribute("aria-invalid");
    let ok = true;
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      emailErr.textContent = "Enter a valid email address.";
      emailInput.setAttribute("aria-invalid", "true");
      ok = false;
    }
    if (password.length < 6) {
      passErr.textContent = "Password must be at least 6 characters.";
      passInput.setAttribute("aria-invalid", "true");
      ok = false;
    }
    if (!ok) return emailInput.focus();

    submit.disabled = true;
    submit.classList.add("is-loading");
    const res = await auth.login(email, password);
    submit.disabled = false;
    submit.classList.remove("is-loading");
    if (!res.ok) {
      err.textContent = res.error;
      passInput.focus();
      return;
    }
    toast(`Welcome, ${res.user.name}`, "success");
    onSuccess();
  });

  root.appendChild(
    h("main", { class: "login-card" },
      h("div", { class: "brand brand-lg" },
        h("span", { class: "brand-mark" }, h("i", { "data-lucide": "store" })),
        h("div", {}, h("h1", {}, "RSMS"), h("p", { class: "muted" }, "Retail Shop Management System"))
      ),
      form,
      h("p", { class: "muted small", style: "text-align:center" },
        "New here? ", h("a", { href: "#/register" }, "Create a shop account"), " or ", h("a", { href: "#/register?demo=1" }, "try the free 14-day demo")),
      h("p", { class: "muted small" }, "Demo: owner@rsms.pk / Owner@123 · cashier@rsms.pk / Cashier@123")
    )
  );
}