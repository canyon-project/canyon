import { ConfigProvider, message, theme } from "antd";
import arEG from "antd/es/locale/ar_EG";
import enUS from "antd/es/locale/en_US";
import jaJP from "antd/es/locale/ja_JP";
import zhCN from "antd/es/locale/zh_CN";
import { useRoutes } from "react-router-dom";
import AppAuthGuard from "@/guards/AppAuthGuard";
import CoverageReport from "@/independents/report/realtime.tsx";
import SnapshotReport from "@/independents/report/snapshot.tsx";
import routes from "~react-pages";

const languages = {
  cn: zhCN,
  en: enUS,
  ja: jaJP,
  ar: arEG,
};

const lng = (localStorage.getItem("language") || "cn") as keyof typeof languages;
const direction = lng === "ar" ? "rtl" : "ltr";
document.documentElement.dir = direction;

const { darkAlgorithm } = theme;

routes.push({
  path: "/report/-/:provider/:org/:repo/:subject/:subjectID/-*",
  element: <CoverageReport />,
});

routes.push({
  path: "/report/-/:provider/:org/:repo/snapshot/:snapshotID/-*",
  element: <SnapshotReport />,
});

message.config({});

const App = () => {
  const isDark =
    localStorage.getItem("theme") === "dark" || (!localStorage.getItem("theme") && false);

  return (
    <ConfigProvider
      locale={languages[lng]}
      direction={direction}
      theme={{
        token: {
          colorPrimary: "#0071c2",
        },
        algorithm: isDark ? [darkAlgorithm] : [],
      }}
    >
      <AppAuthGuard>{useRoutes(routes)}</AppAuthGuard>
    </ConfigProvider>
  );
};

export default App;
