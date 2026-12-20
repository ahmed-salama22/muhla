import { UploadButton } from "@/components/ToastButton";
import { firstName } from "@/lib/roles";
import { getSession } from "@/lib/session";

// Quick Search home. T1: the prototype's first-day state (pHome with data 'empty'); search modes arrive in T13.
export default async function HomePage() {
  const { user } = await getSession();
  return (
    <div className="home">
      <div className="hw">
        <h1>Hello {firstName(user)}, let’s wake up your contracts</h1>
        <p className="hsub">
          Mohla reads every signed contract and answers in plain words, with the clause behind each
          answer. Bring contracts in from Signit, Google Drive, OneDrive or your computer to begin.
        </p>
        <UploadButton />
      </div>
    </div>
  );
}
