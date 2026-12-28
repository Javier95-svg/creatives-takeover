import { Link } from "react-router-dom";
import LegalLayout, { LegalSection } from "@/components/legal/LegalLayout";

const CONTENTS = [
  { id: "acceptance", label: "Acceptance" },
  { id: "service", label: "The service" },
  { id: "accounts", label: "Accounts" },
  { id: "acceptable-use", label: "Acceptable use" },
  { id: "your-content", label: "Your content" },
  { id: "ai-outputs", label: "AI outputs" },
  { id: "payments", label: "Payments and cancelling" },
  { id: "community", label: "Community and mentors" },
  { id: "privacy", label: "Privacy" },
  { id: "third-party-services", label: "Third-party services" },
  { id: "availability", label: "Availability" },
  { id: "disclaimers", label: "Disclaimers" },
  { id: "liability", label: "Liability" },
  { id: "indemnity", label: "Indemnity" },
  { id: "termination", label: "Termination" },
  { id: "governing-law", label: "Governing law" },
  { id: "general", label: "General terms" },
  { id: "contact", label: "Contact us" },
];

const Terms = () => {
  return (
    <LegalLayout
      path="/terms"
      title="Terms of Service"
      lastUpdated="December 28, 2026"
      metaDescription="The Terms of Service for Creatives Takeover: Pulse Workspace and its AI tools, Founder ID, community, mentors, subscriptions and credits, cancellation, and program use."
      lede="The agreement between you and Creatives Takeover Ltd for using the platform: what we provide, what we ask of you, how payments and cancelling work, and what happens if something goes wrong."
      contents={CONTENTS}
    >
            <LegalSection id="acceptance" number={1} title="Acceptance of these terms">
                <p><span className="legal-num">1.1.</span> By accessing or using the service, you agree to these Terms and our Privacy Policy.</p>
                <p><span className="legal-num">1.2.</span> If you do not agree, do not use the service.</p>
                <p><span className="legal-num">1.3.</span> These Terms are made between you and Creatives Takeover Ltd, a company registered in England and Wales (Company No. 16741912). If you use the service on behalf of a business or organization, you represent that you have authority to bind that entity.</p>
                <p><span className="legal-num">1.4.</span> We may update these Terms from time to time. We will give you at least 30 days&apos; notice of material changes by email or with a notice in the product. If you keep using the service after the changes take effect, the updated Terms apply; if you do not agree, you can stop using the service and cancel your subscription.</p>
              </LegalSection>

            <LegalSection id="service" number={2} title="Description of the service">
                <p>Creatives Takeover is the place where founders and builders start and test their projects, and where programs follow their founders&apos; progress.</p>
                <p>The service includes, for example:</p>
                <ul>
                  <li><strong>Pulse Workspace:</strong> AI-assisted tools for each stage of a project, from defining the customer and testing demand to building a first version and planning go-to-market.</li>
                  <li><strong>Founder ID:</strong> a public profile page for you and your project.</li>
                  <li><strong>Resources:</strong> Startup Pedia, Newspaper, Podcast, and research tools such as investor and accelerator search.</li>
                  <li><strong>Community:</strong> profiles, posts, comments, matching and messaging.</li>
                  <li><strong>Mentor Network and Marketplace:</strong> finding and booking mentors and service providers.</li>
                  <li><strong>Tools for programs:</strong> features that let accelerators, incubators and universities follow their founders&apos; progress.</li>
                </ul>
                <p><span className="legal-num">2.1.</span> Features may change over time. Some tools may be in beta, may be renamed, or may be added, modified, paused, or removed without permanent availability.</p>
                <p><span className="legal-num">2.2.</span> Some parts of the service require a paid subscription, credits, or both.</p>
                <p><span className="legal-num">2.3.</span> Programs. Accelerators, incubators, universities and similar organizations use program features under a separate written proposal or agreement with us. Where that agreement and these Terms differ, the agreement applies to that program. Founders who join a program&apos;s cohort decide what they share by accepting the invitation, as described in our Privacy Policy.</p>
              </LegalSection>

            <LegalSection id="accounts" number={3} title="Accounts and eligibility">
                <p><span className="legal-num">3.1.</span> You must provide accurate information and keep it reasonably up to date.</p>
                <p><span className="legal-num">3.2.</span> You are responsible for safeguarding your login credentials and for activity under your account.</p>
                <p><span className="legal-num">3.3.</span> You must be at least 18 years old and legally capable of entering a binding agreement to use the service.</p>
                <p><span className="legal-num">3.4.</span> We may suspend or restrict accounts that appear fraudulent, abusive, duplicated without authorization, or otherwise in violation of these Terms.</p>
              </LegalSection>

            <LegalSection id="acceptable-use" number={4} title="Acceptable use">
                <p><span className="legal-num">4.1.</span> You may use the service only for lawful purposes and in accordance with these Terms.</p>
                <p>You must not:</p>
                <ul>
                  <li>Break the law or infringe another person&apos;s rights.</li>
                  <li>Post or send abusive, defamatory, hateful, fraudulent, or misleading content.</li>
                  <li>Upload malware, malicious code, or harmful files.</li>
                  <li>Interfere with the service, security controls, or infrastructure.</li>
                  <li>Scrape, reverse engineer, or use automated methods to extract data or reproduce substantial parts of the service without our written permission.</li>
                  <li>Use the platform to spam, impersonate others, or manipulate community interactions.</li>
                  <li>Use the service to build a competing product through unauthorized extraction of prompts, outputs, system behavior, or platform data.</li>
                </ul>
                <p><span className="legal-num">4.2.</span> We may investigate suspected violations and take action including content removal, feature restriction, suspension, or termination.</p>
              </LegalSection>

            <LegalSection id="your-content" number={5} title="Your content and intellectual property">
                <p><span className="legal-num">5.1.</span> You retain ownership of the content you create, upload, or submit to the service, including startup notes, prompts, files, posts, comments, and messages, subject to the rights you grant below.</p>
                <p><span className="legal-num">5.2.</span> You grant us a non-exclusive, worldwide, royalty-free license to host, process, store, reproduce, and display your content as needed to operate, secure, and improve the service.</p>
                <p><span className="legal-num">5.3.</span> If you choose to share content publicly or within community surfaces, you grant us the right to display and distribute that content within those features.</p>
                <p><span className="legal-num">5.4.</span> You represent that you have the necessary rights to upload or share your content and that doing so does not violate law or third-party rights.</p>
                <p><span className="legal-num">5.5.</span> The service itself, including software, branding, design, workflows, and platform content other than your content, belongs to Creatives Takeover or its licensors and is protected by law.</p>
              </LegalSection>

            <LegalSection id="ai-outputs" number={6} title="AI features and outputs">
                <p><span className="legal-num">6.1.</span> Our AI-powered features are designed to help you think, validate, plan, and execute faster. Outputs are generated from models and may be incomplete, inaccurate, biased, or outdated.</p>
                <p><span className="legal-num">6.2.</span> You are responsible for reviewing, testing, and validating AI outputs before relying on them.</p>
                <p><span className="legal-num">6.3.</span> The service does not provide legal, tax, accounting, regulated investment, or other professional advice.</p>
                <p><span className="legal-num">6.4.</span> We do not guarantee funding, revenue, product-market fit, launch success, customer demand, or any particular business outcome.</p>
                <p><span className="legal-num">6.5.</span> Private workspace content is treated as private by default unless you choose to publish or share it through a public feature.</p>
              </LegalSection>

            <LegalSection id="payments" number={7} title="Subscriptions, credits and payments">
                <p><span className="legal-num">7.1.</span> We may offer free and paid plans, credits, usage-based limits, promotional access, and beta access. Current plan and feature details are shown on the platform and may change over time.</p>
                <p><span className="legal-num">7.2.</span> Paid plans are billed monthly or yearly, in advance, and renew automatically at the end of each billing period until you cancel.</p>
                <p><span className="legal-num">7.3.</span> You authorize us and our payment providers to charge the payment method associated with your account for applicable fees, taxes, and renewals.</p>
                <p><span className="legal-num">7.4.</span> Credits, usage allowances, and feature access may vary by plan. Unless expressly stated otherwise, unused credits do not roll over.</p>
                <p><span className="legal-num">7.5.</span> We may change pricing, credit allocations, or plan structure in the future. Where required, we will provide notice before changes take effect.</p>
                <p><span className="legal-num">7.6.</span> Refunds are only provided where required by law or where we expressly agree otherwise.</p>
                <p><span className="legal-num">7.7.</span> Cancelling. You can cancel at any time from Settings, under Plan &amp; billing (Manage subscription), or by emailing admin@creatives-takeover.com. Cancellation stops the next renewal; your paid access continues until the end of the current billing period, and then your account moves to the free plan. Your saved work stays.</p>
                <p><span className="legal-num">7.8.</span> Your 14-day right to cancel. If you are a consumer in the UK or the EU, you may cancel a new paid subscription within 14 days of buying it. If you start using paid features during those 14 days, you ask us to begin the service straight away, and any refund will be reduced in proportion to what you have used. Contact admin@creatives-takeover.com to cancel.</p>
              </LegalSection>

            <LegalSection id="community" number={8} title="Community, messaging and marketplace">
                <p><span className="legal-num">8.1.</span> Community and messaging features exist to help founders connect, learn, collaborate, and get support. You are responsible for what you post and send.</p>
                <p><span className="legal-num">8.2.</span> We may moderate, remove, restrict, or review content that violates these Terms, harms the platform, or creates legal or safety risk.</p>
                <p><span className="legal-num">8.3.</span> Mentors, Marketplace providers, investors and other people you meet through the platform are independent. They are not our employees or agents, and we do not supervise their advice or services.</p>
                <p><span className="legal-num">8.4.</span> Mentor sessions are booked on the platform with credits. Any payment, contract or other arrangement you make with a mentor, provider or investor outside the platform is between you and them.</p>
                <p><span className="legal-num">8.5.</span> If you offer your time or services as a mentor or provider, you must describe yourself and your services accurately, honour the bookings you accept, and keep confidential what founders share with you. We may review, edit or remove listings that break these Terms.</p>
                <p><span className="legal-num">8.6.</span> We facilitate introductions, discovery, and platform communication, but we are not responsible for independent advice, arrangements, conduct, or outcomes arising from those relationships.</p>
                <p><span className="legal-num">8.7.</span> You can report a public page, post or message with the report option next to it, or by email. Reports are private: we do not tell the person you reported who sent it.</p>
                <p><span className="legal-num">8.8.</span> Some actions have daily limits, such as posts, comments and connection requests, with lower limits for new accounts. Our software may pause an action or hide a reported item until we review it. Only a person decides to suspend or close an account.</p>
                <p><span className="legal-num">8.9.</span> If we hide your content or restrict your account, we tell you why, unless the law prevents it or it would help someone cause harm. You can appeal by email to <a href="mailto:admin@creatives-takeover.com?subject=Appeal">admin@creatives-takeover.com</a>. We answer appeals within 7 days.</p>
              </LegalSection>

            <LegalSection id="privacy" number={9} title="Privacy">
                <p><span className="legal-num">9.1.</span> Your use of the service is also governed by our <Link to="/privacy-policy">Privacy Policy</Link>, which explains how we collect, use, and protect personal information.</p>
                <p><span className="legal-num">9.2.</span> By using the service, you acknowledge that some features require us to process content you provide in order to deliver the service.</p>
              </LegalSection>

            <LegalSection id="third-party-services" number={10} title="Third-party services">
                <p><span className="legal-num">10.1.</span> We may rely on or link to third-party tools and providers, including payment providers, infrastructure vendors, AI vendors, scheduling tools, authentication services, and external websites.</p>
                <p><span className="legal-num">10.2.</span> Those third parties operate under their own terms and privacy notices. We are not responsible for their independent content, security, availability, or conduct.</p>
              </LegalSection>

            <LegalSection id="availability" number={11} title="Availability and changes">
                <p><span className="legal-num">11.1.</span> We aim to keep the service available, but we do not guarantee uninterrupted or error-free operation.</p>
                <p><span className="legal-num">11.2.</span> We may modify, suspend, or discontinue all or part of the service at any time, including features that are experimental, low-usage, or under maintenance.</p>
              </LegalSection>

            <LegalSection id="disclaimers" number={12} title="Disclaimers">
                <p><span className="legal-num">12.1.</span> The service is provided "as is" and "as available" to the fullest extent permitted by law.</p>
                <p><span className="legal-num">12.2.</span> We disclaim all implied warranties, including implied warranties of merchantability, fitness for a particular purpose, and non-infringement, except where such disclaimers are prohibited by law.</p>
                <p><span className="legal-num">12.3.</span> We do not warrant that the service will meet every expectation, be continuously available, or produce error-free outputs.</p>
              </LegalSection>

            <LegalSection id="liability" number={13} title="Limitation of liability">
                <p><span className="legal-num">13.1.</span> To the maximum extent permitted by law, Creatives Takeover and its affiliates, officers, employees, and agents will not be liable for indirect, incidental, special, consequential, exemplary, or punitive damages, or for loss of profits, revenues, goodwill, data, or business opportunity.</p>
                <p><span className="legal-num">13.2.</span> To the maximum extent permitted by law, our total aggregate liability arising out of or relating to the service or these Terms will not exceed the greater of: (a) the amount you paid us in the 12 months before the event giving rise to the claim, or (b) GBP 100.</p>
                <p><span className="legal-num">13.3.</span> Nothing in these Terms excludes or limits liability that cannot be excluded under applicable law.</p>
              </LegalSection>

            <LegalSection id="indemnity" number={14} title="Indemnity">
                <p><span className="legal-num">14.1.</span> You agree to indemnify and hold harmless Creatives Takeover and its affiliates, officers, employees, and agents from claims, losses, liabilities, and expenses arising out of your misuse of the service, your content, or your violation of these Terms or applicable law.</p>
              </LegalSection>

            <LegalSection id="termination" number={15} title="Suspension and termination">
                <p><span className="legal-num">15.1.</span> You may stop using the service at any time. You can cancel your subscription as described in section 7, or delete your account in Settings, which also cancels any paid subscription.</p>
                <p><span className="legal-num">15.2.</span> We may suspend or terminate access if you violate these Terms, create legal or security risk, misuse the platform, fail to pay applicable fees, or if we discontinue the service.</p>
                <p><span className="legal-num">15.3.</span> On termination, your right to use the service ends immediately, but provisions that should reasonably survive termination will continue to apply.</p>
              </LegalSection>

            <LegalSection id="governing-law" number={16} title="Governing law">
                <p><span className="legal-num">16.1.</span> These Terms are governed by the laws of England and Wales.</p>
                <p><span className="legal-num">16.2.</span> Subject to any non-excludable consumer rights, disputes arising out of or relating to these Terms or the service will be subject to the courts of England and Wales.</p>
              </LegalSection>

            <LegalSection id="general" number={17} title="General terms">
                <p><span className="legal-num">17.1.</span> These Terms and the Privacy Policy, together with any written program agreement under section 2.3, form the entire agreement between you and us regarding the service.</p>
                <p><span className="legal-num">17.2.</span> If any provision is found unenforceable, the remaining provisions will remain in effect.</p>
                <p><span className="legal-num">17.3.</span> Our failure to enforce a provision is not a waiver of that provision.</p>
                <p><span className="legal-num">17.4.</span> You may not assign these Terms without our prior written consent. We may assign them as part of a merger, reorganization, or transfer of the business.</p>
              </LegalSection>

            <LegalSection id="contact" number={18} title="Contact us">
                <p>Questions about these Terms:</p>
                <dl className="grid gap-6 rounded-xl border border-border p-5 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">General support</dt>
                    <dd className="mt-1"><a href="mailto:admin@creatives-takeover.com">admin@creatives-takeover.com</a></dd>
                    <dd className="mt-1"><Link to="/contact">creatives-takeover.com/contact</Link></dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Founder &amp; CEO</dt>
                    <dd className="mt-1"><a href="mailto:javier@creatives-takeover.com">javier@creatives-takeover.com</a></dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Registered office</dt>
                    <dd className="mt-1 text-foreground">Creatives Takeover Ltd, Company No. 16741912, 71-75 Shelton Street, Covent Garden, London, WC2H 9JQ, United Kingdom</dd>
                  </div>
                </dl>
                <p className="text-sm text-muted-foreground">By creating an account or using Creatives Takeover, you confirm that you have read and understood these Terms and agree to be bound by them.</p>
              </LegalSection>
    </LegalLayout>
  );
};

export default Terms;
