import { type Metadata } from "next";
import { Suspense } from "react";

import { DesignerView } from "./designer-view";

export const metadata: Metadata = { title: "Document designer" };

export default function DesignerPage() {
  return (
    <Suspense>
      <DesignerView />
    </Suspense>
  );
}
