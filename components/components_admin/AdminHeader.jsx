import Image from "next/image";
import { SquaresFourIcon, GearIcon, UsersIcon,ChartBarIcon,QuestionIcon } from "@phosphor-icons/react";
import { signOut } from "@/lib/auth-client";
import { useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";

export default function AdminHeader({startTransition}) {
  const router = useRouter();

  const handleNav = (href) => (e) =>{
    e.preventDefault();
    startTransition(()=>{
      router.push(href);
    })
  }
  return (
    <header className="flex border-b py-3 px-4 flex-row justify-between fixed w-full top-0 bg-white z-20">
      <div className="w-full flex flex-row gap-5 item-center justify-between">
        <div className="flex">
          <Image src="/logo.png" width="120" height="100" alt="Bookaroo" />
        </div>
        <nav className="hidden md:flex flex-row gap-3">
          <button className="flex gap-2 items-center" onClick={handleNav("/admin")}><SquaresFourIcon size={25} weight="duotone"/>Dashboard</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/users")}><UsersIcon size={25} weight="duotone" /> Accounts</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/forms")}><ClipboardList size={21} /> Forms</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/demo-requests")}><ClipboardList size={21} /> Demo Requests</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/settings")}><GearIcon size={25} weight="duotone" /> Settings</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/reports")}><ChartBarIcon size={25} weight="duotone" /> Reports</button>
          <button className="flex gap-2 items-center" onClick={handleNav("/admin/support")}><QuestionIcon size={25} weight="duotone" /> Support</button>
        </nav>
        <div className="hidden md:flex">
            <button onClick={() => signOut({ callbackUrl: "/auth/login" })}>Sign Out</button>
        </div>
        <div className="flex md:hidden">
          Menu
        </div>
      </div>
    </header>
  );
}
  
