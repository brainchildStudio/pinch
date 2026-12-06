import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import { Pinch } from "./app/Pinch.tsx";

if (new URLSearchParams(location.search).has("thumb")) document.documentElement.classList.add("thumb");
createRoot(document.getElementById("root")!).render(<Pinch />);
