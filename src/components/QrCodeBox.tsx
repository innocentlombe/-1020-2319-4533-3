import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  value: string;
  size?: number;
  label?: string;
}

export function QrCodeBox({ value, size = 128, label }: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: {
        dark: '#111317',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  return (
    <div className="inline-flex flex-col items-center gap-2 bg-white border border-[#E2E5E9] p-3 rounded-sm">
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`QR code for ${value}`}
          width={size}
          height={size}
          className="block"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="bg-[#F3F4F6] flex items-center justify-center text-xs text-[#5C6470]"
        >
          Generating QR
        </div>
      )}
      <div className="text-[11px] font-mono tabular-nums text-[#111317] tracking-tight text-center">
        {label ?? value}
      </div>
    </div>
  );
}
