if (!process.env.WIN_CSC_LINK?.trim()) {
  console.error("Signed Windows packaging requires WIN_CSC_LINK in the authorized operator environment. No signer material was read.");
  process.exitCode = 1;
}
