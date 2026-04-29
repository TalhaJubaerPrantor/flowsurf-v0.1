"use client";

import Navbar from "@/components/Navbar/Navbar";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useState, useEffect, useRef } from "react";
import Logo from "@/components/Logo";

export default function HomeContent() {
  const router = useRouter();
  const [isScrolledToEnd, setIsScrolledToEnd] = useState(false);
  const [shouldTextScroll, setShouldTextScroll] = useState(false);
  const secondBannerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const blankSpaceRef = useRef<HTMLDivElement>(null);
  const lastScrollTop = useRef(0);
  const hasScrolledPastThreshold = useRef(false);

  useEffect(() => {
    const handleScroll = () => {
      const windowHeight = window.innerHeight;
      const documentHeight = document.documentElement.scrollHeight;
      const scrollTop = window.scrollY || document.documentElement.scrollTop;
      
      // Determine scroll direction
      const isScrollingDown = scrollTop > lastScrollTop.current;
      lastScrollTop.current = scrollTop;
      
      // Check if scrolled to the end (within 100px of bottom)
      const isAtEnd = scrollTop + windowHeight >= documentHeight - 100;
      setIsScrolledToEnd(isAtEnd);
      
      // Check if 2nd banner has started appearing
      if (secondBannerRef.current && blankSpaceRef.current) {
        const blankSpaceTop = blankSpaceRef.current.offsetTop;
        const blankSpaceHeight = blankSpaceRef.current.offsetHeight;
        const blankSpaceBottom = blankSpaceTop + blankSpaceHeight;
        
        // When the bottom of blank space reaches the viewport, start scrolling
        const shouldStartScrolling = scrollTop + windowHeight >= blankSpaceBottom;
        
        // Track if we've scrolled past the threshold (only when scrolling down)
        if (isScrollingDown && shouldStartScrolling) {
          hasScrolledPastThreshold.current = true;
        }
        
        if (isScrollingDown) {
          // Only allow transition when scrolling down
          setShouldTextScroll(shouldStartScrolling);
        } else {
          // When scrolling up, only revert if we haven't scrolled past threshold yet
          // or if we're clearly above it (prevents blinking)
          if (hasScrolledPastThreshold.current) {
            // Once past threshold, use same threshold for both directions to prevent blink
            setShouldTextScroll(shouldStartScrolling);
            // Reset flag when we're clearly back above threshold
            if (scrollTop + windowHeight < blankSpaceBottom - 5) {
              hasScrolledPastThreshold.current = false;
            }
          } else {
            setShouldTextScroll(false);
          }
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll(); // Check initial state
    lastScrollTop.current = window.scrollY || document.documentElement.scrollTop;

    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  return (
    <div className="min-h-screen bg-white flex flex-col relative">
      {/* Top Banner - Background */}
      <div className={`w-full absolute top-0 left-0 z-10 transition-opacity duration-300 ${isScrolledToEnd ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <Image
          src="/top-banner.svg"
          alt="Top Banner"
          width={1920}
          height={200}
          className="w-full h-auto"
          priority
        />
      </div>

      {/* Navbar - Hide container but keep logo visible */}
      <div className={isScrolledToEnd ? 'opacity-0 pointer-events-none transition-opacity duration-300' : 'opacity-100 transition-opacity duration-300'}>
        <Navbar />
      </div>
      {/* Logo - Always visible */}
      <div className="fixed top-[35px] left-[220px] md:left-[260px] z-50">
        <Logo />
      </div>

      {/* Blank Space - Screen Height (after navbar, accounting for banner height) */}
      <div className="h-screen w-full relative z-10"></div>

      {/* Centered Text - Fixed until 2nd banner appears, then scrolls smoothly */}
      <div 
        ref={textRef}
        className={`fixed inset-0 flex flex-col items-center justify-center z-30 pointer-events-none ${
          shouldTextScroll ? 'hidden' : ''
        }`}
      >
        <h1 className="text-6xl md:text-8xl text-center text-gray-900 mb-6" style={{ fontFamily: 'var(--font-caveat)' }}>
          The Human-AI Interface
          <br />
          from The Future
        </h1>
        <p className="text-center text-gray-900" style={{ fontFamily: 'var(--font-outfit)', fontSize: '20px' }}>
          Imagine all of your{' '}
          <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">PDF</span>
          {' '}
          <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Docs</span>
          {' '}
          <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Whiteboards</span>
          {' '}
          <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Research</span>
          {' '}
          <br />
          <span className="mt-1.5 inline-block">
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Notes</span>
            {' '}
            and{' '}
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Focus</span>
            {' '}
            connected in one  infinite canvas.
          </span>
        </p>
        <button 
          className="mt-8 px-6 py-3 bg-blue-500 text-white rounded-3xl font-medium hover:bg-blue-600 transition-colors pointer-events-auto"
          style={{ fontFamily: 'var(--font-outfit)' }}
        >
          Get Early Access
        </button>
      </div>

      {/* Blank Space - Screen Height after centered text */}
      <div ref={blankSpaceRef} className="w-full relative z-10" style={{ height: '150vh' }}></div>

      {/* Scrollable text version - appears after blank space at correct position */}
      <div 
        className={`relative flex flex-col items-center justify-center z-30 pointer-events-none ${
          shouldTextScroll ? '' : 'hidden'
        }`}
        style={{ minHeight: '100vh', marginTop: 'calc(-100vh + 0px)' }}
      >
          <h1 className="text-6xl md:text-8xl text-center text-gray-900 mb-6" style={{ fontFamily: 'var(--font-caveat)' }}>
            The Human-AI Interface
            <br />
            from The Future
          </h1>
          <p className="text-center text-gray-900" style={{ fontFamily: 'var(--font-outfit)', fontSize: '20px' }}>
            Imagine all of your{' '}
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">PDF</span>
            {' '}
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Docs</span>
            {' '}
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Whiteboards</span>
            {' '}
            <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Research</span>
            {' '}
            <br />
            <span className="mt-1.5 inline-block">
              <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Notes</span>
              {' '}
              and{' '}
              <span className="border-[0.5px] border-gray-900 px-0.5 py-0.5 rounded">Focus</span>
              {' '}
              connected in one  infinite canvas.
            </span>
          </p>
          <button 
            className="mt-8 px-6 py-3 bg-blue-500 text-white rounded-3xl font-medium hover:bg-blue-600 transition-colors pointer-events-auto"
            style={{ fontFamily: 'var(--font-outfit)' }}
          >
            Get Early Access
          </button>
      </div>

      {/* 2nd Banner */}
      <div ref={secondBannerRef} className="w-full relative z-10">
        <Image
          src="/2nd-banner.svg"
          alt="2nd Banner"
          width={1920}
          height={200}
          className="w-full h-auto"
          priority
        />
      </div>

      {/* 3rd Banner */}
      <div className="w-full relative z-10">
        <Image
          src="/3rd-banner.svg"
          alt="3rd Banner"
          width={1920}
          height={200}
          className="w-full h-auto"
          priority
        />
      </div>

      {/* 4th Banner */}
      <div className="w-full relative z-10 mt-20">
        <Image
          src="/4th-banner.svg"
          alt="4th Banner"
          width={1920}
          height={200}
          className="w-full h-auto"
          priority
        />
      </div>

      {/* Content after 4th banner with background color */}
      <div className="w-full relative z-10 py-12 flex justify-center mb-32" style={{ backgroundColor: 'rgb(255, 255, 255)' }}>
        <button 
          className="px-8 py-4 text-white font-medium hover:opacity-90 transition-opacity"
          style={{ backgroundColor: '#68A7EC', fontFamily: 'var(--font-outfit)', borderRadius: '9999px' }}
        >
          Upload a PDF
        </button>
      </div>

      {/* 5th Banner */}
      <div className="w-full relative z-10" style={{ padding: '10%', backgroundColor: '#F8F9FA' }}>
        <Image
          src="/5th-banner.svg"
          alt="5th Banner"
          width={1920}
          height={200}
          className="w-full h-auto"
          priority
        />
      </div>

      {/* 6th Banner */}
      <div className="w-full relative z-10" style={{ marginTop: '0', marginBottom: '80px' }}>
        <div 
          className="w-full bg-center bg-no-repeat relative"
          style={{
            backgroundImage: 'url(/6th-banner.svg)',
            backgroundSize: '100% 100%',
            backgroundRepeat: 'no-repeat',
            width: '100%',
            paddingBottom: '38.05%' // Aspect ratio: 487/1280 = 0.38046875
          }}
        >
          <div className="absolute inset-0 flex items-center justify-center">
            <button 
              className="px-8 py-4 text-white font-medium hover:opacity-90 transition-opacity pointer-events-auto"
              style={{ 
                backgroundColor: '#68A7EC', 
                fontFamily: 'var(--font-outfit)', 
                borderRadius: '9999px',
                fontSize: '16px',
                marginTop: '200px',
                marginLeft: '-1330px'
              }}
            >
              I'm convinced, sign me up
            </button>
          </div>
        </div>
      </div>

      {/* 7th Banner */}
      <div className="w-full relative z-10">
        <div 
          className="w-full bg-center bg-no-repeat relative"
          style={{
            backgroundImage: 'url(/8th-banner.svg), url(/7th-banner.svg)',
            backgroundSize: '85% auto, 100% 100%',
            backgroundPosition: 'center bottom, center',
            backgroundRepeat: 'no-repeat, no-repeat',
            width: '100%',
            paddingBottom: '37.42%' // Aspect ratio: 479/1280 = 0.37421875
          }}
        >
          {/* Content overlay */}
          <div className="absolute inset-0 flex flex-col justify-center items-center px-8 md:px-16" style={{ marginTop: '-250px' }}>
            {/* First Row */}
            <div className="flex flex-wrap gap-4 mb-8 max-w-[1600px] w-full">
              {/* First Column - 50% width */}
              <div className="w-full md:w-[50%] flex flex-col gap-4">
                <div className="scale-150 origin-left">
                  <Logo />
                </div>
                <p className="text-gray-900 text-sm md:text-base" style={{ fontFamily: 'var(--font-outfit)' }}>
                  Flowsurf – The Way UI is Supposed to Work. <br /> Intelligent, Intuitive, and Doesn't Break Your Flow.
                </p>
                <div className="flex items-center gap-16">
                  <a href="#" className="hover:opacity-80 transition-opacity" aria-label="Facebook">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <rect width="24" height="24" rx="2" fill="#1a1a1a"/>
                      <path d="M9 8h-3v4h3v12h5V12h3.642l.358-4H14V8.667c0-.955.192-1.333 1.115-1.333H18V3h-3.808c-3.596 0-5.192 1.583-5.192 4.615V8z" fill="#ffffff"/>
                    </svg>
                  </a>
                  <a href="#" className="text-gray-700 hover:text-gray-900 transition-colors" aria-label="Instagram">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                  </a>
                  <a href="#" className="text-gray-700 hover:text-gray-900 transition-colors" aria-label="X">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                  </a>
                  <a href="#" className="text-gray-700 hover:text-gray-900 transition-colors" aria-label="LinkedIn">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
                    </svg>
                  </a>
                </div>
              </div>
              
              {/* Second Column - Equal width */}
              <div className="w-full md:flex-1 flex flex-col gap-4">
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Company</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>About</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Contact Us</a>
              </div>
              
              {/* Third Column - Equal width */}
              <div className="w-full md:flex-1 flex flex-col gap-4">
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Resources</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Blogs</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>FAQs</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Pricing</a>
              </div>
              
              {/* Fourth Column - Equal width */}
              <div className="w-full md:flex-1 flex flex-col gap-4">
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Policy</a>
                <a href="#" className="text-gray-900 text-base hover:text-gray-700 transition-colors" style={{ fontFamily: 'var(--font-outfit)' }}>Terms of Service</a>
              </div>
            </div>
          </div>
          
          {/* Copyright text at bottom left */}
          <div className="absolute bottom-4 left-4">
            <p className="text-gray-900 text-sm" style={{ fontFamily: 'var(--font-outfit)' }}>
              © 2025 Flowsurf
            </p>
          </div>
        </div>
      </div>
      
    </div>
  );
}

