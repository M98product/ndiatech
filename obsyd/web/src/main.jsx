import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import "./index.css";
import Layout from "./components/Layout.jsx";
import Explore from "./pages/Explore.jsx";
import Launch from "./pages/Launch.jsx";
import Token from "./pages/Token.jsx";
import Swap from "./pages/Swap.jsx";
import Portfolio from "./pages/Portfolio.jsx";
import WalletPage from "./pages/WalletPage.jsx";
import Fees from "./pages/Fees.jsx";
import Docs from "./pages/Docs.jsx";
import { startIndexer } from "./lib/indexer.js";
import { autoReconnect } from "./lib/wallet.js";

startIndexer();
autoReconnect();

function ScrollTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <ScrollTop />
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Explore />} />
          <Route path="/launch" element={<Launch />} />
          <Route path="/t/:address" element={<Token />} />
          <Route path="/swap" element={<Swap />} />
          <Route path="/portfolio" element={<Portfolio />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/fees" element={<Fees />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="*" element={<div className="wrap page-head"><h1>Page introuvable</h1></div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
