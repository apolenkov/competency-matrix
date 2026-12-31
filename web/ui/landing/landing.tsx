"use client";

import "./landing.css";

import { type JSX } from "react";

import { SignInCard, type SignInCardProperties } from "./sign-in-card.tsx";
import { Skyline } from "./skyline.tsx";

const NO_BREAK_SPACE = "\u{A0}";

/**
The bar of the pages before the sign-in: the name alone, there is no menu yet.
*/
export function LandingHead(): JSX.Element {
  return (
    <header className="lc-top">
      <div className="lc-wrap">
        <span className="lc-brand">Матрица компетенций</span>
      </div>
    </header>
  );
}

/**
The three steps under the picture, word for word after the mockup.
*/
function Steps(): JSX.Element {
  return (
    <ol className="lc-steps">
      <li>
        <b>1. Отметьте навыки</b>
        Ответы сохраняются сами.
      </li>
      <li>
        <b>2. Лид оценит отдельно</b>
        Вслепую, по тем же навыкам.
      </li>
      <li>
        <b>3. Поговорите об итогах</b>И договоритесь, что развивать.
      </li>
    </ol>
  );
}

/**
The first page after the mockup the owner approved: the sign-in card next to
the picture of skills. The grid puts the title above the card and the picture under the title,
so on a phone the form is read before the picture without moving anything in the markup.
*/
export function LandingScreen(properties: SignInCardProperties): JSX.Element {
  return (
    <div className="land">
      <LandingHead />
      <main id="main-content" className="lc-wrap lc-hero">
        <h1>
          {"Всё, что вы умеете, "}
          <span>{`на${NO_BREAK_SPACE}одной карте`}</span>
        </h1>
        <SignInCard {...properties} />
        <section className="lc-rest">
          <p className="lc-lead">
            Отметьте навыки от «не знаю» до «сложные задачи». Можно ответить сразу за целую тему.
          </p>
          <Skyline />
          <Steps />
        </section>
      </main>
    </div>
  );
}
