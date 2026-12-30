// Login screen: branded card matching the app's design system (login-card + brand),
// same demo auth and onSuccess flow as before.
import { auth } from "../auth.js";
import { h } from "../ui.js";

export function renderLogin(root, onSuccess) {
  root.innerHTML = "";

  const username = h("input", { id: "lg-user", type: "text", autocomplete: "username", required: true, placeholder: "e.g. shop owner" });
  const password = h("input", { id: "lg-pass", type: "password", autocomplete: "current-password", required: true, placeholder: "Your password" });
  const err = h("p", { class: "form-error", id: "lg-error", role: "alert" });
  const submit = h("button", { type: "submit", class: "btn btn-primary btn-block" }, "Sign in");

  const form = h("form", { novalidate: true },
    h("div", { class: "field" }, h("label", { for: "lg-user" }, "Username"), username),
    h("div", { class: "field" }, h("label", { for: "lg-pass" }, "Password"), password),
    err,
    submit,
    h("p", { class: "muted small", style: "text-align:center;margin-top:.75rem" },
      "New here? ", h("a", { href: "#/register" }, "Create your shop account"))
  );

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    err.textContent = "";
    if (!username.value.trim()) return (err.textContent = "Enter your username");
    if (!password.value.trim()) return (err.textContent = "Enter your password");
    submit.disabled = true;
    submit.classList.add("is-loading");
    auth.login({ username: username.value.trim(), password: password.value }).then(() => {
      submit.disabled = false;
      submit.classList.remove("is-loading");
      onSuccess();
    });
  });

  root.appendChild(
    h("main", { class: "login-card" },
      h("div", { class: "brand brand-lg" },
        h("span", { class: "brand-mark" }, h("i", { "data-lucide": "store" })),
        h("div", {},
          h("h1", {}, "RSMS"),
          h("p", { class: "muted", style: "margin:0" }, "Retail Shop Management"))
      ),
      form,
      h("p", { class: "muted small", style: "text-align:center" },
        "Demo mode: any username and password signs you in.")
    )
  );

  if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
  username.focus();
}