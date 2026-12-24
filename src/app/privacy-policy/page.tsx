"use client";

import React from "react";
import PrivacyContent from "../../components/privacy-content";

export default function PrivacyPolicyPage() {
  return (
    <div className="pt-12">
      {/* Hero */}
      <section className="py-12 bg-gradient-to-b from-[#0a0a0f] to-[#0f0f18]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="font-teko text-5xl sm:text-6xl font-bold text-white mb-4">
            PRIVACY POLICY
          </h1>
          <p className="text-gray-400">
            Last updated: December 2026
          </p>
        </div>
      </section>

      <section className="py-10 bg-[#0f0f18]">
        <PrivacyContent />
      </section>
    </div>
  );
}
