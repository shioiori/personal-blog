import { Inter, Noto_Serif_SC } from "next/font/google";
import { Header } from "../../components/header";
import { Providers } from "@/src/context/providers";
import { FloatingMusicBox } from "@/src/components/music/FloatingMusicBox";
import { FloatingListenBox } from "@/src/components/english/listen/FloatingListenBox";
import { Toaster } from "@/src/components/ui/Sonner";
import { SplitScreen } from "@/src/components/split/SplitScreen";
import { Language } from "@/src/components/enums";

const inter = Inter({ subsets: ["latin"] });

const notoSerifSC = Noto_Serif_SC({
  weight: ["400", "700"],
  variable: "--font-noto-serif-sc",
  display: "swap",
  preload: false,
});

export default async function RootLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: { locale: Language };
}) {
  const { locale } = await params;
  return (
    <html lang={locale}>
      <body className={`${inter.className} ${notoSerifSC.variable}`}>
        <Providers locale={locale}>
          <SplitScreen topOnly={<><FloatingMusicBox /><FloatingListenBox /></>}>
            <div className="min-h-screen bg-background px-0 sm:px-4 md:px-16">
              <Header />
              <div className="mx-auto flex items-center justify-center">
                <div className="container px-4 py-8 max-w-full overflow-x-hidden">{children}</div>
              </div>
            </div>
          </SplitScreen>
          <Toaster />
        </Providers>
      </body>
    </html>
  );
}
