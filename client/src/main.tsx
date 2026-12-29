import { spaceQueryClient } from "@hatch/space-sdk/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { blackOpsOneDataUri } from "./assets/black-ops-one-data";
import { chakraPetchBoldDataUri } from "./assets/chakra-petch-bold-data";
import { chakraPetchSemiboldDataUri } from "./assets/chakra-petch-semibold-data";
import { iconDataUri } from "./assets/icon-data";
import "./theme.css";

// Fontes e ícone embutidos como texto (data URI), sem arquivo
// binário solto: o @font-face entra aqui, antes da primeira tela.
const embeddedStyle = document.createElement("style");
embeddedStyle.textContent = `
@font-face{font-family:"Black Ops One";font-style:normal;font-weight:400;font-display:swap;src:url("${blackOpsOneDataUri}") format("woff2");}
@font-face{font-family:"Chakra Petch";font-style:normal;font-weight:600;font-display:swap;src:url("${chakraPetchSemiboldDataUri}") format("woff2");}
@font-face{font-family:"Chakra Petch";font-style:normal;font-weight:700;font-display:swap;src:url("${chakraPetchBoldDataUri}") format("woff2");}
`;
document.head.appendChild(embeddedStyle);
const iconLink = document.createElement("link");
iconLink.rel = "icon";
iconLink.href = iconDataUri;
document.head.appendChild(iconLink);

const rootEl = document.querySelector<HTMLElement>("[data-generated-space-root]");
if (!rootEl) {
  throw new Error("missing generated space root element");
}

// If you edit this file: keep `<QueryClientProvider client={spaceQueryClient}>`
// wrapping the app (every space shares the SDK's QueryClient), and keep
// BOTH the `hatch-space-root` class AND the `data-hatch-space-root`
// attribute on the outer div. The SDK styles select on
// `.hatch-space-root[data-hatch-space-root]` to apply mobile safe-area
// insets (notches, gesture bars, etc.), correct viewport sizing, and the
// hosting header/chrome offsets — dropping either breaks layout silently.
createRoot(rootEl).render(
  <StrictMode>
    <QueryClientProvider client={spaceQueryClient}>
      <div className="hatch-space-root" data-hatch-space-root>
        <App />
      </div>
    </QueryClientProvider>
  </StrictMode>,
);
