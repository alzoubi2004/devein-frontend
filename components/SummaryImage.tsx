"use client";

import Image from "next/image";
import { ImageIcon } from "lucide-react";
import { useState } from "react";

export default function SummaryImage({ image }: { image: { src: string; alt: string } | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative grid aspect-square w-20 shrink-0 place-items-center overflow-hidden rounded-lg sm:w-28 bg-slate-900">
      {image && !failed ? (
        <Image fill unoptimized src={image.src} alt={image.alt} className="object-cover"
          onError={() => setFailed(true)} />
      ) : (
        <ImageIcon aria-hidden="true" className="h-8 w-8 text-slate-600" />
      )}
    </div>
  );
}
