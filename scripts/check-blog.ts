/**
 * npm run check:blog — reads every post in content/blog and fails with the file name and the reason when one
 * breaks the contract (missing title or date, bad date, unusable file name). Runs before every build, so a bad
 * post stops the build instead of reaching the site. An empty folder is fine.
 */
import { BlogContractError, readPosts } from "@/lib/blog";

try {
  const posts = readPosts();
  console.log(`blog: ${posts.length} post${posts.length === 1 ? "" : "s"} OK`);
} catch (err) {
  if (err instanceof BlogContractError) {
    console.error(`blog: ${err.message}`);
    process.exit(1);
  }
  throw err;
}
