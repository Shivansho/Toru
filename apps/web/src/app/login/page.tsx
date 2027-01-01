import Welcome from '@/components/Welcome';
export const dynamic = 'force-dynamic';
export default function Page() {
  return <Welcome stage="login" campus={process.env.CAMPUS_NAME} />;
}
