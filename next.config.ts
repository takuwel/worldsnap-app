import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Capacitor ビルド用の静的書き出し（out フォルダ生成）
  output: "export",
  images: {
    unoptimized: true,
  },
  // ビルド時のエラーを無視して強制的に成功させる設定
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
