"use client";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { useRouter } from "next/navigation";
import Logo from "@/components/Logo";

export default function Navbar() {
    const router = useRouter();
    const [open, setOpen] = useState(false);

    return (
        <nav className="w-full px-4 md:px-8 py-4 relative z-20">
            {/* Fixed Logo */}
            <div className="fixed top-[35px] left-[220px] md:left-[260px] z-50">
                <Logo />
            </div>
            
            {/* Light gray/white rounded container with shadow */}
            <div className="max-w-[90rem] mx-auto bg-gray-50 rounded-4xl shadow-md px-6 py-4 flex justify-between items-center relative">
                {/* Logo placeholder to maintain layout spacing */}
                <div className="opacity-0 pointer-events-none">
                    <Logo />
                </div>

                {/* Desktop Navigation - Centered */}
                <div className="hidden md:flex items-center gap-6 absolute left-1/2 transform -translate-x-1/2">
                    <a href="#product" className="text-gray-600 hover:text-gray-900 font-sans text-sm transition-colors">
                        Product
                    </a>
                    <a href="#resources" className="text-gray-600 hover:text-gray-900 font-sans text-sm transition-colors">
                        Resources
                    </a>
                    <a href="#company" className="text-gray-600 hover:text-gray-900 font-sans text-sm transition-colors">
                        Company
                    </a>
                </div>

                {/* Try Now Button - Right side */}
                <div className="hidden md:block">
                    <button
                        onClick={() => router.push("/auth")}
                        className="px-5 py-2 bg-gray-800 text-white rounded-2xl font-sans text-sm hover:bg-gray-900 transition-colors"
                    >
                        Try Now
                    </button>
                </div>

                {/* Mobile Menu Button */}
                <button
                    className="md:hidden text-gray-800"
                    onClick={() => setOpen(!open)}
                >
                    {open ? <X size={24} /> : <Menu size={24} />}
                </button>

                {/* Mobile Dropdown */}
                {open && (
                    <div className="absolute top-full left-4 right-4 mt-2 bg-white border border-gray-200 rounded-xl shadow-lg p-4 flex flex-col space-y-3 font-sans text-sm">
                        <a href="#product" className="text-gray-600 hover:text-gray-900">Product</a>
                        <a href="#resources" className="text-gray-600 hover:text-gray-900">Resources</a>
                        <a href="#company" className="text-gray-600 hover:text-gray-900">Company</a>
                        <button
                            onClick={() => {
                                router.push("/auth");
                                setOpen(false);
                            }}
                            className="mt-2 px-4 py-2 bg-gray-800 text-white rounded-2xl hover:bg-gray-900 transition-colors"
                        >
                            Try Now
                        </button>
                    </div>
                )}
            </div>
        </nav>
    );
}
