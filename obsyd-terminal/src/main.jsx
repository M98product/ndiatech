import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import "./index.css";
import Layout from "./components/Layout.jsx";
import Pulse from "./pages/Pulse.jsx";
import Markets from "./pages/Markets.jsx";
import Token from "./pages/Token.jsx";
import Portfolio from "./pages/Portfolio.jsx";
import Track from "./pages/Track.jsx";
import WalletPage from "./pages/WalletPage.jsx";
import { autoReconnect } from "./lib/wallet.js";

autoReconnect();

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <ScrollTop />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Pulse />} />
          <Route path="/markets" element={<Markets />} />
          <Route path="/t/:address" element={<Token />} />
          <Route path="/track" element={<Track />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="*" element={<div className="wrap page-head"><h1>Page introuvable</h1></div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
