/**
 * Renders a simple login form.
 * Calls `onSuccess` callback when login succeeds.
 */

export function renderLogin(root, onSuccess) {
  const form = document.createElement("form");
  form.className = "login-form";
  form.innerHTML = `
    <h2>Welcome to RSMS</h2>
    <label for="username">Username</label>
    <input id="username" type="text" required />
    <label for="password">Password</label>
    <input id="password" type="password" required />
    <button type="submit" class="btn btn-primary">Login</button>
  `;

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const username = form.querySelector("#username").value.trim();
    const password = form.querySelector("#password").value.trim();
    // Use demo auth
    import("../auth.js").then(({ auth }) => {
      auth.login({ username, password }).then(() => {
        onSuccess();
      });
    });
  });

  root.innerHTML = "";
  root.appendChild(form);
}