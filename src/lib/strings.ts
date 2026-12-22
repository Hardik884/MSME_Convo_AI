// All user-facing text in one place, so Hindi/Marathi can be added later.

export const t = {
  appName: "MSME Conversational AI",
  tagline: "AI workspace for supporting micro and small enterprises",

  settings: "Settings",

  // Sign-in and team
  signInTitle: "Welcome back",
  signInHelp: "Sign in to your team's workspace.",
  signUpTitle: "Join your team",
  signUpHelp: "Everyone in the team sees the same enterprises and chats.",
  signIn: "Sign in",
  signOut: "Sign out",
  createAccount: "Create account",
  noAccount: "New here?",
  haveAccount: "Already have an account?",
  yourName: "Your name",
  email: "Email",
  password: "Password",
  passwordHelp: "At least 8 characters.",
  showPassword: "Show password",
  hidePassword: "Hide password",
  wrongPassword: "That email or password is not right.",
  confirmEmail: "Account created. Open the link we emailed you, then sign in.",
  addPeopleHelp: "To add someone, send them the app's link. Anyone who creates an account sees and can change everything.",
  notInTeam: "Your account could not join the team. Sign out and sign in again.",
  teamMembers: (n: number) => `Team (${n})`,
  teamMember: "Team member",
  you: "You",
  owner: "Owner",
  teamProgress: "Team progress",
  sourcesUsed: (n: number) => `Based on ${n} source${n === 1 ? "" : "s"}`,
  progressCounts: (pct: number, open: number, outputs: number, results: number) =>
    `Profile ${pct}% · ${open} open problem${open === 1 ? "" : "s"} · ${outputs} output${outputs === 1 ? "" : "s"} · ${results} result${results === 1 ? "" : "s"}`,

  // Start page and empty chat
  startTitle: "Which enterprise are we helping today?",
  startHelp: "Pick one from the list, or add a new one.",
  chatEmptyTitle: "What do you know so far?",
  chatEmptyHelp:
    "Tell the AI about costs, products, customers or problems. You can also attach documents, photos of bills or voice notes.",

  // Enterprise list
  enterprises: "Enterprises",
  newEnterprise: "New enterprise",
  search: "Search enterprises",
  noEnterprises: "No enterprises yet. Create the first one.",
  profileComplete: "profile complete",
  lastActivity: "Last activity",

  // New enterprise form
  newEnterpriseHelp: "Start with whatever information is available.",
  nameLabel: "Enterprise name or identifier",
  namePlaceholder: "e.g. Sunita's herbal products unit",
  contactLabel: "Entrepreneur / contact person",
  contactPlaceholder: "Name",
  locationLabel: "Location",
  locationPlaceholder: "Village, town or district",
  sectorLabel: "Sector",
  sectorPlaceholder: "Select or enter sector",
  descriptionLabel: "Tell us about this enterprise",
  descriptionPlaceholder:
    "What does it do? Who runs it? What does it sell? Enter whatever you currently know...",
  aiAssistTitle: "AI-assisted profile creation",
  aiAssistBody:
    "The AI extracts relevant information from your description and proposes profile updates for your review.",
  createEnterprise: "Create enterprise",
  creating: "Creating…",

  // Workspace
  inputPlaceholder: "Ask anything or add information...",
  send: "Send",
  thinking: "Thinking…",
  chat: "Chat",
  profile: "Profile",
  problems: "Problems",
  outputs: "Outputs",
  files: "Files",
  uploadDocument: "Upload document",
  uploadHelp:
    "Add bills, registers, price lists, bank statements, project reports, photos or voice notes. The AI reads them and uses them in its advice. PDF, photo, Word, Excel, PowerPoint, text or audio, up to 15 MB.",
  uploadPrivacy: "Avoid uploading Aadhaar, PAN or bank account details unless they are really needed.",
  readingDocument: (name: string) => `Reading ${name}…`,
  fileUnsupported: "This file type is not supported. Save it as PDF, Word (.docx) or Excel (.xlsx).",
  fileTooLarge: "This file is larger than 15 MB. Please upload a smaller file or split it.",
  noDocuments: "No documents yet.",
  documentFailed: "Could not read",
  documentReading: "Reading…",
  openFile: "Open",
  tryAgain: "Try again",
  delete: "Delete",
  confirmDeleteDocument: (name: string) =>
    `Delete "${name}"? The facts and pending profile updates that came from it will also be removed.`,
  findProblems: "Find problems",
  summary: "Enterprise summary",
  summaryShort: "Summary",
  proposalsPending: (n: number) => `${n} profile update${n === 1 ? "" : "s"} proposed`,
  review: "Review",
  accept: "Accept",
  reject: "Reject",
  acceptAll: "Accept all",
  edit: "Edit",
  save: "Save",
  cancel: "Cancel",
  close: "Close",
  unknown: "Not known yet",
  facts: "Facts behind this",
  researchSolutions: "Research solutions",
  researching: "Researching…",
  choose: "Choose",
  chosen: "Chosen",
  makeOutput: "Create output",
  recordOutcome: "Record outcome",
  copy: "Copy",
  copied: "Copied",
  shareWhatsApp: "Share on WhatsApp",
  downloadPdf: "Download PDF",
  micUnsupported: "Voice input is not supported in this browser.",
  retry: "Retry",
  offline: "You seem to be offline. Your message was not sent.",
  offlineBanner: "You are offline. You can read what is loaded; sending needs a connection.",
  loadingWorkspace: "Loading enterprise…",
  // Web links
  addLink: "Add web link",
  linkHelp:
    "The business's website, Google Maps listing, Instagram page or online shop. The AI reads the page (reviews, prices, products). Some sites block reading.",
  linkUrl: "Link (https://…)",
  linkName: "Name (optional)",
  readLink: "Read this page",

  // Team library
  library: "Team library",
  libraryHelp:
    "Documents for the whole team, used when advising every enterprise: scheme guidelines, our playbooks, trusted suppliers and buyers, training material.",
  libraryCategory: "What is it?",
  libraryCategories: {
    scheme: "Scheme guidelines",
    playbook: "Our playbook / method",
    suppliers: "Trusted suppliers",
    buyers: "Buyers / markets",
    other: "Other",
  } as Record<string, string>,

  // Registrations checklist
  registrations: "Registrations & finance",
  registrationsHelp: "Record only yes / no. Never enter Aadhaar, PAN, GST or account numbers.",
  notePlaceholder: "Note (optional)",

  // Monthly numbers
  monthlyNumbers: "Monthly numbers",
  monthlyHelp: "Sales and costs each month let the AI spot trends. Rough numbers are fine.",
  addMonth: "Add or update a month",
  month: "Month",
  profit: "Profit",
  margin: "Margin",
  sales: "Sales",
  noNumbers: "No months recorded yet.",

  // Feedback on answers
  helpful: "Helpful",
  notHelpful: "Not helpful",
  feedbackPrompt: "What was wrong or missing? The AI will use this note to do better next time. (optional)",
  editOutput: "Edit",
  editedNote: "Your edits are saved and used as a good example for future documents.",

  // Market prices
  marketPrices: "Check mandi price",
  commodity: "Commodity",
  commodityPlaceholder: "e.g. Onion, Turmeric, Wheat, Tomato",
  state: "State (optional)",
  checkPrices: "Check prices",
  perQuintal: "₹ per quintal (100 kg)",
  saveToRecord: "Save to record",
  savedToRecord: "Saved to the enterprise record.",
  pricesWider: "No prices from that state today, so these are from across India.",
  noPrices: "No recent prices found. Check the spelling (use the common English name).",

};

export const SECTORS = [
  "Food processing",
  "Handloom / textiles",
  "Herbal / cosmetics",
  "Agriculture / allied",
  "Handicrafts",
  "Retail / trading",
  "Services",
  "Manufacturing",
];
