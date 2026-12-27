// Generate static, crawlable sign links and one page per sign from a single template.
import {mkdir,readFile,writeFile} from "node:fs/promises";
// CSS is maintained independently; never write image files from this generator.
const check=process.argv.includes("--check");
const mismatches=[];
async function emit(url,content){
  if(check){
    const actual=await readFile(url,"utf8").catch(e=>{if(e.code==="ENOENT")return null;throw e;});
    if(actual!==content)mismatches.push(url.pathname);
  }else{
    await mkdir(new URL("./",url),{recursive:true});
    await writeFile(url,content);
  }
}
const signs=[
  ["aries","♈","おひつじ座"],["taurus","♉","おうし座"],["gemini","♊","ふたご座"],
  ["cancer","♋","かに座"],["leo","♌","しし座"],["virgo","♍","おとめ座"],
  ["libra","♎","てんびん座"],["scorpio","♏","さそり座"],["sagittarius","♐","いて座"],
  ["capricorn","♑","やぎ座"],["aquarius","♒","みずがめ座"],["pisces","♓","うお座"]
];
const homeName="今日の星暦";
const siteOrigin="https://ozox.net";
const ogpImage=siteOrigin+"/images/ogp.jpg";
const ogpAlt="今日の星暦。星の流れを味方に、より豊かな一日を。時間別の無料12星座占い。";
const contactUrl="https://docs.google.com/forms/d/e/1FAIpQLSf4oqso0CBTu6oHB3b-g7Dwg9-cSUGjDglanIxSbTuHGSmj1A/viewform?usp=publish-editor";
const homeTitle=homeName+"｜星の動きから今日の運勢を時間別に読み解く無料12星座占い";
const homeDescription="今日の星暦は、星の動きから今日の運勢を時間別に読み解く無料の12星座占いです。総合運・恋愛対人運・金運・仕事運から、星の流れを味方につける過ごし方や、一日の予定を立てるヒントをお届けします。";
const art=(i,y=Math.floor(i/4)*20)=>`<span class="art" aria-hidden="true" style="--x:${i%4*100/3}%;--y:${y}%"></span>`;
const grid=(base,current=-1)=>`<nav class="zodiac-list" aria-label="12星座一覧">${signs.map(([slug,,name],i)=>`<a class="zodiac-card" data-sign-link href="${base}${slug}.html"${i===current?' aria-current="page"':''}>${art(i)}<span>${name}</span></a>`).join("\n")}</nav>`;
const sparkles='<div class="scene-sparkles" aria-hidden="true">'+Array.from({length:10},()=>'<span class="scene-sparkle"></span>').join("")+'</div>';
const ornament=`<div class="ornament" aria-hidden="true">${art(23)}</div>`;
const footer=base=>`<footer class="site-footer">
      <nav class="footer-links" aria-label="フッターナビゲーション"><a href="${base}index.html">HOME</a><span aria-hidden="true">｜</span><a href="${base}privacy.html">プライバシーポリシー</a><span aria-hidden="true">｜</span><a href="${contactUrl}">お問合せ</a><span aria-hidden="true">｜</span></nav>
      <p class="footer-related"><a href="https://p-birthday.net/">無料12星座占いまとめ Petit Birthday</a></p>
      <p class="footer-copyright">© ${homeName}</p>
      <img class="footer-clouds" src="${base}images/footer-clouds.webp" alt="" aria-hidden="true" width="1200" height="240"></footer>`;
const head=(base,pageTitle,description,pagePath="")=>`<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <!-- Google Tag Manager -->
  <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-WZ4XG399"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
  </script>
  <!-- End Google Tag Manager -->
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#faf0df">
  <title>${pageTitle}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${siteOrigin}/${pagePath}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="ja_JP">
  <meta property="og:site_name" content="${homeName}">
  <meta property="og:title" content="${pageTitle}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${siteOrigin}/${pagePath}">
  <meta property="og:image" content="${ogpImage}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${ogpAlt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${pageTitle}">
  <meta name="twitter:description" content="${description}">
  <meta name="twitter:image" content="${ogpImage}">
  <meta name="twitter:image:alt" content="${ogpAlt}">
  <link rel="icon" href="${base}favicon.ico">
  <link rel="icon" type="image/png" sizes="96x96" href="${base}images/favicon.png">
  <link rel="stylesheet" href="${base}css/common.css">
</head>`;
const home=`${head("./",homeTitle,homeDescription)}
<body>
  <main class="paper">
    <header class="home-hero">
      ${ornament}
      <h1>${homeName}</h1>
      <p class="hero-copy">星の流れを味方に、<br>より豊かな一日を。</p>
      <div class="hero-illustration" aria-hidden="true">${sparkles}${art(22,99.6)}</div>
      <div class="hero-message">
      <p>今日の星暦は、運の良し悪しを伝えるのではなく、星の動きから時間帯ごとの特徴や過ごし方を読み解く占いサイトです。</p>
      <p>星の流れをヒントに、あなた自身で一日の予定を考え、日々の暮らしに活かしてみましょう。</p>
      </div>
    </header>
    <section id="sign-list" aria-labelledby="signListTitle">
      <h2 id="signListTitle" class="section-rule">12星座から選ぶ</h2>
      ${grid("./")}
    </section>
    ${footer("./")}
  </main>
  <script type="module">
    const sign=new URLSearchParams(location.search).get("sign");
    const link=[...document.querySelectorAll("[data-sign-link]")].find(a=>a.getAttribute("href")==="./"+sign+".html");
    if(link){const url=new URL(link.href);const date=new URLSearchParams(location.search).get("date");if(date)url.searchParams.set("date",date);location.replace(url.href);}
  </script>
</body>
</html>\n`;
await emit(new URL("../index.html",import.meta.url),home);
for(const [i,[slug,symbol,name]] of signs.entries()){
  const page=`${head("./",name+"の今日の運勢・時間別占い｜"+homeName,name+"の今日の運勢を星の動きから時間別に読み解く無料占い。総合運・恋愛対人運・金運・仕事運から、星の流れを味方につける過ごし方やおすすめの行動をご紹介します。",slug+".html")}
<body data-sign="${slug}">
  <a class="skip-link" href="#main">運勢へ移動</a>
  <main class="paper" id="main">
    <nav class="site-nav" aria-label="ページナビゲーション"><a href="./index.html">‹ ホーム</a></nav>
    <header class="sign-heading">
      <span class="sign-symbol" aria-hidden="true">${symbol}︎</span>
      <h1>${name}</h1>
      <p class="latin-name">${slug[0].toUpperCase()+slug.slice(1)}</p>
    </header>
    <nav class="date-nav" aria-label="日付を選ぶ">
      <button class="date-prev" id="prevDay" type="button">‹ 昨日</button>
      <time id="viewDate" aria-live="polite">日付を確認中</time>
      <button class="date-next" id="nextDay" type="button">明日 ›</button>
    </nav>
    <button id="returnToday" class="today-link" type="button" hidden>今日に戻る</button>
    <div id="currentIntro" class="current-intro">
      <div class="planet-scene" aria-hidden="true"><div id="planetArt" class="planet-art"></div>${sparkles}</div>
      <h2 id="currentTitle">今の運勢</h2>
      <p id="currentRange" class="current-range"></p>
    </div>
    <div class="category-nav" aria-label="運勢のカテゴリー">
      <div class="category-switch" role="group" aria-label="今の運勢と時間別の運勢のカテゴリー">
        <button type="button" id="overallCategory" aria-pressed="true">総合運</button>
        <button type="button" id="loveCategory" aria-pressed="false">恋愛対人運</button>
        <button type="button" id="moneyCategory" aria-pressed="false">金運</button>
        <button type="button" id="workCategory" aria-pressed="false">仕事運</button>
      </div>
      <p id="moneyNote" class="category-note" hidden>お金との向き合い方のヒントです。売買・契約・投資は実際の金額や条件をもとに判断し、必要な支払いや返済は期限通りに。</p>
    </div>
    <section id="currentSection" class="current-content" aria-labelledby="currentTitle">
      <div id="currentTimeFortune" aria-live="polite"><p class="status">運勢を読み込んでいます…</p></div>
    </section>
    <section class="timeline" aria-labelledby="timelineTitle">
      <div class="timeline-divider" aria-hidden="true">${art(23)}</div>
      <div class="timeline-heading">
        <h2 id="timelineTitle">時間別の運勢</h2>
        <div class="text-controls">
          <button id="openAll" class="text-button" type="button" disabled>すべて開く</button><span class="control-sep" aria-hidden="true">|</span><button id="closeAll" class="text-button" type="button" disabled>すべて閉じる</button>
        </div>
      </div>
      <div id="timeSchedule" aria-live="polite"><p class="status">時間別の運勢を読み込んでいます…</p></div>
      <noscript><p>運勢の表示にはJavaScriptを有効にしてください。</p></noscript>
    </section>
    <section class="midterm" aria-labelledby="midtermTitle">
      <div class="timeline-divider" aria-hidden="true">${art(23)}</div>
      <div class="timeline-heading midterm-heading"><h2 id="midtermTitle">今のあなたの星の流れ</h2></div>
      <div id="midtermSchedule" aria-live="polite"><p class="status">星の流れを読み込んでいます…</p></div>
    </section>
    <section id="sign-list" class="sign-footer" aria-labelledby="signListTitle">
      <h2 id="signListTitle" class="section-rule">12星座一覧</h2>
      ${grid("./",i)}
    </section>
    ${footer("./")}
  </main>
  <script defer src="./engine/ephemeris-store.js"></script>
  <script type="module" src="./engine/fortune-page.js"></script>
</body>
</html>\n`;
  await emit(new URL("../"+slug+".html",import.meta.url),page);
}

// Privacy policy approved by the owner; keep generated content in sync with the policy.
for(const [slug,name] of [["privacy","プライバシーポリシー"]]){
  const infoHead=head("./",name+"｜"+homeName,name+"のご案内。",slug+".html").replace("</head>",'  <meta name="robots" content="noindex">\n</head>');
  const infoPage=`${infoHead}
<body>
  <main class="paper">
    <nav class="site-nav" aria-label="ページナビゲーション"><a href="./index.html">‹ ホーム</a></nav>
    <header class="sign-heading privacy-heading">
      <h1>${name}</h1>
    </header>
    <section class="privacy-content" aria-label="${name}">
      <p>今日の星暦（以下「当サイト」といいます。）では、利用者の個人情報を適切に取り扱うため、以下のプライバシーポリシーを定めます。</p>

      <section>
        <h2>個人情報の取得と利用目的</h2>
        <p>当サイトでは、お問い合わせの際に、Googleフォームを通じてお名前、お問い合わせ内容、メールアドレス（任意）などの情報を取得します。</p>
        <p>取得した情報は、お問い合わせへの回答や必要なご連絡、サービスの改善のために利用し、これらの目的以外には、法令に基づく場合を除き、ご本人の同意なく利用することはありません。</p>
        <p>お問い合わせフォームはGoogleが提供するサービスです。Googleによる情報の取り扱いについては、<a href="https://policies.google.com/privacy?hl=ja">Googleのプライバシーポリシー</a>をご確認ください。</p>
      </section>

      <section>
        <h2>Cookie（クッキー）について</h2>
        <p>Cookieとは、ウェブサイトにアクセスした際に、利用者のブラウザに保存される小さな情報のことです。</p>
        <p>当サイトでは、アクセス解析や今後導入する広告配信サービスにおいて、Cookieなどの技術が利用される場合があります。Cookieの受け取りを拒否したり、保存されたCookieを削除したりすることは、ブラウザの設定から行えます。</p>
      </section>

      <section>
        <h2>個人情報の管理</h2>
        <p>当サイトは、取得した個人情報の漏えい、紛失、不正アクセスなどを防ぐため、適切な管理に努めます。個人情報は利用目的に必要な期間に限って保管し、不要になった情報は適切に削除します。</p>
      </section>

      <section>
        <h2>個人情報の第三者への提供</h2>
        <p>当サイトは、ご本人の同意がある場合や法令に基づく場合など、法令で認められる場合を除き、個人情報を第三者に提供しません。ただし、利用目的の達成に必要な範囲で情報の取り扱いを外部のサービス提供者に委託する場合があります。</p>
      </section>

      <section>
        <h2>個人情報の開示・訂正・削除など</h2>
        <p>ご本人から、当サイトが保有する個人情報の開示、訂正、利用停止、削除などのお申し出があった場合には、ご本人であることを確認のうえ、法令に従い対応します。</p>
      </section>

      <section>
        <h2>アクセス解析ツールについて</h2>
        <p>当サイトでは、Googleタグマネージャーを使用してタグを管理しています。利用状況の把握とサービスの改善を目的として、Googleが提供するアクセス解析ツール「Google Analytics（Googleアナリティクス）」を利用する場合があります。</p>
        <p>アクセス解析が有効な場合、Cookieなどを利用して、閲覧したページ、アクセス日時、端末やブラウザに関する情報などがGoogleに送信される場合があります。Googleによる情報の利用については、<a href="https://policies.google.com/technologies/partner-sites?hl=ja">Googleのサービスを使用するサイトやアプリから収集した情報の利用について</a>をご覧ください。</p>
        <p>アクセス解析への情報送信は、<a href="https://support.google.com/analytics/answer/181881?hl=ja">Googleアナリティクス オプトアウト アドオン</a>を利用することで無効にできます。</p>
      </section>

      <section>
        <h2>Googleの広告配信について</h2>
        <p>当サイトでは、第三者配信の広告サービス「Google AdSense（グーグル アドセンス）」の導入を予定しています。現在は未導入です。</p>
        <p>導入後は、Googleや第三者配信事業者が、当サイトや他のウェブサイトへの過去のアクセス情報などをもとに広告を配信するためにCookieを使用する場合があります。Googleの広告用Cookieにより、Googleとその広告配信パートナーは利用者の関心に合わせた広告を表示することがあります。</p>
        <p>広告の配信や効果測定、不正防止のため、Googleや第三者の広告配信事業者・広告ネットワークが、Cookie、ウェブビーコン（閲覧情報などを取得する仕組み）、IPアドレス、端末やブラウザに関する情報などを利用し、広告の表示やクリックに関する情報を収集・利用する場合があります。これらの情報は、広告配信や効果測定のためにGoogleや広告配信パートナーの間で共有される場合があります。詳しくは、<a href="https://policies.google.com/technologies/partner-sites?hl=ja">Googleのサービスを使用するサイトやアプリから収集した情報の利用について</a>をご覧ください。</p>
        <p>利用者は、<a href="https://myadcenter.google.com/">Google マイ アド センター</a>からパーソナライズド広告を無効にできます。また、第三者配信事業者によるパーソナライズド広告については、<a href="https://www.aboutads.info/">aboutads.info</a>で一部の事業者の広告用Cookieの使用を無効にできます。</p>
      </section>

      <section>
        <h2>ホスティングサービスについて</h2>
        <p>当サイトはGitHub Pagesを利用して公開します。サイトへのアクセス時には、セキュリティ確保などの目的で、GitHubによってIPアドレスが記録されることがあります。詳細は、<a href="https://docs.github.com/ja/site-policy/privacy-policies/github-general-privacy-statement">GitHubのプライバシーステートメント</a>をご覧ください。</p>
      </section>

      <section>
        <h2>お問い合わせ</h2>
        <p>当サイト運営者の氏名、住所等については、ご本人からの求めに応じ、法令に従い遅滞なく回答いたします。</p>
        <p>個人情報の取り扱いや本プライバシーポリシーに関するお問い合わせは、<a href="${contactUrl}">お問合せフォーム</a>よりご連絡ください。</p>
      </section>

      <section>
        <h2>プライバシーポリシーの変更</h2>
        <p>当サイトは、法令の改正やサービスの変更などに応じて、本プライバシーポリシーを見直し、必要に応じて変更します。変更後の内容はこのページに掲載します。</p>
      </section>
      <p class="policy-updated">最終更新日：2026年12月20日</p>
    </section>
    ${footer("./")}
  </main>
</body>
</html>\n`;
  await emit(new URL("../"+slug+".html",import.meta.url),infoPage);
}

// Only the public, indexable pages belong in the sitemap. Date/category query
// parameters are UI state; the privacy policy is deliberately excluded from indexing.
const sitemapPaths=["",...signs.map(([slug])=>slug+".html")];
const sitemap=`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapPaths.map(path=>`  <url><loc>${siteOrigin}/${path}</loc></url>`).join("\n")}
</urlset>
`;
await emit(new URL("../sitemap.xml",import.meta.url),sitemap);
const robots=`User-agent: *
Allow: /

Sitemap: ${siteOrigin}/sitemap.xml
`;
await emit(new URL("../robots.txt",import.meta.url),robots);

if(mismatches.length){console.error("Generated site files differ:\n"+mismatches.join("\n"));process.exitCode=1;}
else if(check)console.log("PASS: all 14 generated HTML pages, sitemap.xml and robots.txt match the template.");
