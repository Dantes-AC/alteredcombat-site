import React from "react";
import { Heart, Megaphone, Trophy, DollarSign, Flame, CreditCard } from "lucide-react";
import { BOOKING_URL, CALENDLY_URL } from "@/lib/constants";

export default function ReferralProgramPage() {
  return (
    <div className="pt-12">
      {/* Hero */}
      <section className="pt-12 pb-6 bg-gradient-to-b from-[#0a0a0f] to-[#0f0f18]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="font-teko text-5xl sm:text-6xl font-bold text-white mb-4">
            KNOW SOMEONE WHO&apos;D LOVE THIS?
          </h1>
          <p className="text-xl text-gray-400 max-w-2xl mx-auto">
            Instead of wasting money on marketing agencies, we&apos;d rather reward
            the customers who actually spread the word. Tell a friend about
            Altered Combat and earn booking credit when they book.
          </p>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-12 bg-[#0f0f18]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-teko text-4xl font-bold text-white text-center mb-6">
            HOW IT WORKS
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center mx-auto">
                <Trophy className="w-8 h-8 text-cyan-400" />
              </div>
              <h3 className="font-teko text-2xl font-bold text-white">
                HAVE AN EPIC EVENT
              </h3>
              <p className="text-gray-400">
                You book with us, we show up and deliver an unforgettable
                experience for you and your guests.
              </p>
            </div>

            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center mx-auto">
                <Megaphone className="w-8 h-8 text-cyan-400" />
              </div>
              <h3 className="font-teko text-2xl font-bold text-white">
                SPREAD THE WORD
              </h3>
              <p className="text-gray-400">
                When someone you know is planning a party or event, tell them
                about Altered Combat and ask them to mention your name when
                they book.
              </p>
            </div>

            <div className="text-center space-y-4">
              <div className="w-16 h-16 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center mx-auto">
                <DollarSign className="w-8 h-8 text-cyan-400" />
              </div>
              <h3 className="font-teko text-2xl font-bold text-white">
                EARN BOOKING CREDIT
              </h3>
              <p className="text-gray-400">
                Once their booking is confirmed, you earn up to $100 in credit
                toward your next event. We&apos;ll send you a gift card code by
                email that you can apply right at checkout.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Why We Do This */}
      <section className="py-12 bg-[#0f0f18]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row gap-10 items-start">
            <div className="flex-shrink-0">
              <div className="w-16 h-16 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center">
                <Flame className="w-8 h-8 text-cyan-400" />
              </div>
            </div>
            <div className="space-y-4">
              <h2 className="font-teko text-4xl font-bold text-white">
                WHY WE DO THIS
              </h2>
              <p className="text-gray-400 text-lg">
                Altered Combat is veteran-owned and built from the ground up by
                people who genuinely love what they do. We&apos;ve been burned by
                marketing agencies — promised leads, delivered excuses, and
                charged a premium for both.
              </p>
              <p className="text-gray-400 text-lg">
                The truth is, our best customers come from word of mouth. When
                someone who&apos;s had a great experience tells a friend, that&apos;s
                worth more than any ad campaign we could run. So instead of
                sending that money to an agency, we&apos;d rather put it back in
                your pocket.
              </p>
              <p className="text-gray-400 text-lg">
                You&apos;re not just a customer — you&apos;re a champion for what we&apos;ve
                built. This program is our way of saying thank you.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How Tracking Works */}
      <section className="py-12 bg-[#0a0a0f]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row gap-10 items-start">
            <div className="flex-shrink-0">
              <div className="w-16 h-16 bg-cyan-500/10 border border-cyan-500/30 rounded-full flex items-center justify-center">
                <CreditCard className="w-8 h-8 text-cyan-400" />
              </div>
            </div>
            <div className="space-y-4">
              <h2 className="font-teko text-4xl font-bold text-white">
                GIVE CREDIT, GET CREDIT
              </h2>
              <p className="text-gray-400 text-lg">
                When your friend books, they select &quot;Word of mouth&quot; from the
                &quot;How did you hear about us?&quot; dropdown. That triggers a second
                field — &quot;What is the full name of the referring customer?&quot; —
                where they enter your name. Once we see your name on the
                booking, we&apos;ll reach out to let you know you&apos;ve earned credit
                and how much.
              </p>
              <p className="text-gray-400 text-lg">
                Prefer to keep it simple? Your friend can also just give us a
                call and mention your name directly. Either way, we&apos;ve got you
                covered.
              </p>
            </div>
          </div>
          <div className="mt-10 flex flex-col items-center">
            <img
              src="/images/Referral_Screenshot.png"
              alt="FareHarbor checkout showing the Word of mouth dropdown and referring customer name field"
              className="w-full max-w-[400px] rounded-lg"
            />
            <p className="mt-2 text-sm text-gray-500">
              What your friend will see at checkout.
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-12 bg-[#0f0f18]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#12121a] border border-cyan-500/30 rounded-2xl p-8 md:p-12 text-center">
            <Heart className="w-10 h-10 text-cyan-400 mx-auto mb-4" />
            <h2 className="font-teko text-3xl sm:text-4xl font-bold text-white mb-3">
              READY TO BOOK YOUR NEXT EVENT?
            </h2>
            <p className="text-gray-400 mb-8 max-w-xl mx-auto">
              Every great referral starts with your own great experience. Book
              your event today — and when your friends ask where the fun came
              from, you&apos;ll know what to tell them.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <a
                href={BOOKING_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary text-lg px-10 py-4"
              >
                Book an Event
              </a>
              <a
                href={CALENDLY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
              >
                Ask a Question →
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
