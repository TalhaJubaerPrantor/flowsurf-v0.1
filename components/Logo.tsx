"use client";

import Image from "next/image";

export default function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      {/* Logo image */}
      <Image
        src="/logo_lightmode.png"
        alt="flowsurf logo"
        width={32}
        height={32}
        className="flex-shrink-0"
      />
      {/* flowsurf text */}
      <span className="text-black font-sans text-lg lowercase tracking-tight font-medium">
        flowsurf
      </span>
    </div>
  );
}

