import { redirect } from "next/navigation";

/**
The employee never reads their own grade, so the old address of the result leads to the self-rating.
*/
export default function MyResultPage(): never {
  redirect("/my/rating");
}
