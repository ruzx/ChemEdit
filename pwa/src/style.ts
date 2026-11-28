// App stylesheet, bundled as text and injected once (keeps the build to one JS file).
import CSS from "./app.css";
const st = document.createElement("style");
st.id = "chemedit-app-css";
st.textContent = CSS;
document.head.appendChild(st);
