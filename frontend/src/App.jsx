import { useState } from "react";
import { AppBar, Box, Tab, Tabs, Toolbar, Typography } from "@mui/material";
import ThemeToggle from "./components/ThemeToggle";
import ChatPage from "./pages/ChatPage";
import DonationPage from "./pages/DonationPage";
import PixelPage from "./pages/PixelPage";

const TABS = { pixel: "Pixel Art", donation: "Donation Image", chat: "Chat" };

const tabFromUrl = () => {
  const name = window.location.hash.slice(1);
  return name in TABS ? name : "pixel";
};

export default function App() {
  const [tab, setTab] = useState(tabFromUrl);
  const [donationId, setDonationId] = useState(null); // a donation project made from the Pixel Art tab

  const changeTab = (name) => {
    setTab(name);
    window.history.replaceState(null, "", `#${name}`);
  };

  const pages = {
    pixel: (
      <PixelPage
        onUseInDonation={(id) => {
          setDonationId(id);
          changeTab("donation");
        }}
      />
    ),
    donation: <DonationPage openId={donationId} />,
    chat: <ChatPage />,
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100dvh" }}>
      <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Toolbar variant="dense">
          <Typography
            variant="h6"
            sx={{ fontWeight: 700, mr: 3, whiteSpace: "nowrap", display: { xs: "none", md: "block" } }}
          >
            portaly-image-creator
          </Typography>
          <Tabs value={tab} onChange={(_, name) => changeTab(name)} variant="scrollable" sx={{ flex: 1, minWidth: 0 }}>
            {Object.entries(TABS).map(([name, label]) => (
              <Tab key={name} value={name} label={label} sx={{ textTransform: "none" }} />
            ))}
          </Tabs>
          <ThemeToggle />
        </Toolbar>
      </AppBar>
      {/* Every tab stays mounted, so switching doesn't lose what you were doing. */}
      {Object.entries(pages).map(([name, page]) => (
        <Box key={name} sx={{ display: tab === name ? "flex" : "none", flex: 1, minHeight: 0, minWidth: 0 }}>
          {page}
        </Box>
      ))}
    </Box>
  );
}
