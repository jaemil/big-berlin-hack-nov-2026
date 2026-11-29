import LoginPage from "../../components/LoginPage";

export const metadata = {
  title: "Sign in · Plenum",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <LoginPage nextPath={next} />;
}
