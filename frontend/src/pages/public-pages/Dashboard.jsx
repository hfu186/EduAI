import { useSelector } from "react-redux";
import { Outlet } from "react-router-dom";

import Sidebar from "@/components/common/Layout/Sidebar";
import Loading from "@/components/common/Loading";

const Dashboard = () => {
  const { loading: authLoading } = useSelector((state) => state.auth);
  const { loading: profileLoading } = useSelector((state) => state.profile);

  if (profileLoading || authLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-[#000814]">
        <Loading />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full bg-[#000814] text-richblack-5">
      <Sidebar />

      <main className="min-w-0 flex-1 overflow-x-clip">
        <div className="mx-auto min-h-full w-11/12 max-w-[1400px] py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default Dashboard;