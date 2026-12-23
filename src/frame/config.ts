// Everything the frame says about this effect: the same file on every branch
export const frame = {
  title: "Cloth hang",
  // The tutorial is at davidfaure.eu/lab/<slug>
  slug: "cloth-hang",
  repo: "https://github.com/davidfaure/lab-cloth-hang",
  // Branch -> its full-screen demo at davidfaure.eu/demos/<demo>/, in the order of the steps.
  // Empty: the Lab's demos are all built from main, no step has its own yet.
  steps: {} as Record<string, string>,
  tags: ["webgl", "three.js", "verlet", "cloth", "simulation"],
  // Empty until the effect ships in Alcide
  alcide: "",
};
