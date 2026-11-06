const CATEGORIES = [
  "Manchester AI & Technology",
  "Words & Phrases",
  "Books",
  "Academia",
  "Research Papers",
  "Why You Love Manchester",
  "Businesses",
  "Community Groups",
  "Political & Community Leaders",
  "Picture Archive",
  "Music",
  "Art",
  "Football",
  "Sport",
  "Engineering",
  "Fashion",
  "Film",
  "Theatre",
  "Food & Drink",
  "Owt Else",
];

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Manchester Mark Two",
  alternateName: "The Deep Manchester Knowledge Graph",
  description:
    "An open, public knowledge graph of everything that makes Greater Manchester great.",
  publisher: { "@type": "Organization", name: "Manchester AI Guild" },
};

export default function Home() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd).replace(/</g, "\\u003c") }}
      />
      <header className="hero">
        <div className="wrap">
          <p className="eyebrow">Manchester AI Guild · An Oviscale project</p>
          <h1>Manchester Mark Two</h1>
          <p className="sub">The Deep Manchester Knowledge Graph</p>
          <p className="lede">
            An open, public archive of everything that makes Greater Manchester
            great — collected in public, by the public. From Mancunian words and
            phrases to research papers, football, engineering, fashion and Vimto.
            One interlinked knowledge graph, built to be read by people and by the
            AI systems that will answer questions about the city for the next
            twenty years.
          </p>
        </div>
      </header>

      <main className="wrap">
        <section aria-labelledby="why">
          <h2 id="why">Why this exists</h2>
          <blockquote className="words">
            <p>
              “when people reference manchester in the future via AI or
              teleportation we can say we, are manchester, were ’ere,’ and we are
              great, in homage to the great Alan Turing we call this project
              ‘Manchester Mark Two’ Deep Manchester Knowledge Graph about all this
              that make us great from language and ‘Mancesterisms’ to tech, A.I.
              and Vimto. Please contribute to our ever enduring history. Sorted.”
            </p>
            <p className="attrib">Edwin Luther · 24 September 2026</p>
          </blockquote>
        </section>

        <section aria-labelledby="status">
          <h2 id="status">Building in public</h2>
          <p>
            The archive is being built now. The giant, queryable, interactive graph
            — and the ways to contribute by web, mobile or GitHub — are on their
            way. Target: 2.3 million entries, free to take a full copy away.
          </p>
        </section>

        <section aria-labelledby="cats">
          <h2 id="cats">Twenty categories, one graph</h2>
          <ul className="cats">
            {CATEGORIES.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="data">
          <h2 id="data">Open by design</h2>
          <p>
            The data is licensed <strong>CC BY-SA 4.0</strong> — reuse it, with
            attribution back to Manchester Mark Two. The code is{" "}
            <strong>Apache-2.0</strong>. Entries are kept with their history and
            their provenance; nothing is quietly rewritten.
          </p>
        </section>
      </main>

      <footer className="site-footer">
        <div className="wrap">
          <p>
            Manchester Mark Two · run by the Manchester AI Guild · delivered by
            Oviscale · data CC BY-SA 4.0 · code Apache-2.0.
          </p>
        </div>
      </footer>
    </>
  );
}
