import React from 'react';
import { Music, Shield, Zap, Lock } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 lg:gap-12">
          {/* Brand info */}
          <div className="md:col-span-1 space-y-4">
            <a href="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                <Music className="w-4 h-4" />
              </div>
              <span className="font-bold text-slate-900 dark:text-white tracking-tight">
                WAV to MP3 Converter
              </span>
            </a>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Fast, free, and private browser-based audio converter. Convert your uncompressed WAV files into high-quality MP3s locally without uploading data to any external server.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              <Lock className="w-3.5 h-3.5" />
              <span>Zero-upload client-side processing</span>
            </div>
          </div>

          {/* Platform Guides */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Platform Guides
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/wav-to-mp3-windows/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Convert WAV on Windows 11/10
                </a>
              </li>
              <li>
                <a href="/wav-to-mp3-mac/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Convert WAV on macOS
                </a>
              </li>
              <li>
                <a href="/wav-to-mp3-iphone/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Convert WAV on iPhone & iPad
                </a>
              </li>
              <li>
                <a href="/wav-to-mp3-android/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Convert WAV on Android
                </a>
              </li>
            </ul>
          </div>

          {/* Resources & Educational */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Audio Resources
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/how-to-convert-wav-to-mp3/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Step-by-Step Conversion Guide
                </a>
              </li>
              <li>
                <a href="/wav-vs-mp3/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  WAV vs MP3: Full Comparison
                </a>
              </li>
              <li>
                <a href="/mp3-bitrate-guide/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  MP3 Bitrate Guide (128 - 320 kbps)
                </a>
              </li>
              <li>
                <a href="/faq/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Frequently Asked Questions
                </a>
              </li>
            </ul>
          </div>

          {/* Legal & About */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Company & Legal
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <a href="/privacy-policy/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="/terms/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Terms of Service
                </a>
              </li>
              <li>
                <a href="/contact/" className="text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
                  Contact Us
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright & open source license attribution */}
        <div className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} WAV to MP3 Converter. All rights reserved. No audio files are ever stored on or transmitted to our servers.</p>
          <p>
            Powered by the open source LAME MP3 encoding engine (LGPL-3.0) running natively via Web Workers.
          </p>
        </div>
      </div>
    </footer>
  );
};

