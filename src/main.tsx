import { createRoot } from "react-dom/client";
import "./app.css";
import App from "./App.tsx";

if (new URLSearchParams(location.search).has("thumb")) document.documentElement.classList.add("thumb");
createRoot(document.getElementById("root")!).render(<App />);
