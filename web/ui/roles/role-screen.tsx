"use client";

import "./roles.css";

import { useRouter } from "next/navigation";
import { type JSX, useState } from "react";

import type { RoleView } from "../../contract/catalog.ts";
import type { DictionaryRow } from "../../contract/dictionaries.ts";
import { Problem } from "../admin/problem.tsx";
import { NameField } from "../admin/team-fields.tsx";
import { type ScreenActions, useScreenActions } from "../admin/use-screen-actions.ts";
import { Band, type Nav } from "../band.tsx";
import { ActionIcon } from "../shell/action-icon.tsx";
import { AskLine } from "../shell/ask-line.tsx";
import { DeleteConfirm } from "../shell/confirm-line.tsx";
import { PageHead } from "../shell/page-head.tsx";
import { SaveBar } from "../shell/save-bar.tsx";
import { dropRole, renameRole } from "./actions.ts";
import { roleDeleteAsk, roleProblem, scaleNames, scoreNote } from "./model.ts";
import { TopicBlock } from "./topic-block.tsx";

interface ControlProperties {
  readonly view: RoleView;
  readonly control: ScreenActions;
  readonly onDone: () => void;
}

function useRoleName({ view, control, onDone }: ControlProperties) {
  const [name, setName] = useState(view.name);
  const [ask, setAsk] = useState("");
  const save = async (): Promise<void> => {
    const problem = roleProblem(name, []);
    if (problem !== "") {
      setAsk(problem);
      return;
    }
    if (await renameRole(control, view.id, name)) onDone();
  };
  return { name, ask, setName, save };
}

/**
The role name being rewritten in place; the save sits in the bar below.
*/
function RoleRename(properties: ControlProperties): JSX.Element {
  const { control, onDone } = properties;
  const draft = useRoleName(properties);
  return (
    <>
      <div className="rl-set">
        <NameField
          title="Название роли"
          name={draft.name}
          isBusy={control.busy}
          onName={draft.setName}
        />
      </div>
      <AskLine text={draft.ask} className="rl-ask" />
      <SaveBar
        what="Название роли"
        isBusy={control.busy}
        onSave={() => {
          void draft.save();
        }}
        onCancel={onDone}
      />
    </>
  );
}

/**
The ask on the spot: what becomes of the people with the role and of the ratings.
*/
function RoleDeleteAsk({ view, control, onDone }: ControlProperties): JSX.Element {
  const router = useRouter();
  const drop = async (): Promise<void> => {
    if (await dropRole(control, view.id)) router.push("/admin/roles");
  };
  return (
    <DeleteConfirm
      ask={roleDeleteAsk(view.name, view.people)}
      isBusy={control.busy}
      drop={drop}
      onCancel={onDone}
    />
  );
}

export interface RoleScreenProperties {
  readonly view: RoleView;
  /**
  The scale steps of the dictionary: the words of the mark buttons.
  */
  readonly scale: readonly DictionaryRow[];
  readonly nav: Nav;
  readonly viewerId: string;
}

type Tool = "none" | "rename" | "delete";

const TOOLS = [
  { icon: "edit", label: "Изменить", tool: "rename" },
  { icon: "delete", label: "Удалить", tool: "delete" },
] as const;

/**
The two tools of a role: rewriting its name and asking about its delete.
*/
function RoleTools({
  tool,
  isBusy,
  onPick,
}: {
  readonly tool: Tool;
  readonly isBusy: boolean;
  readonly onPick: (t: Tool) => void;
}) {
  if (tool === "rename") return null;
  return TOOLS.map((item) => (
    <ActionIcon
      key={item.tool}
      icon={item.icon}
      label={item.label}
      isCaptioned
      isBusy={isBusy}
      onClick={() => {
        onPick(item.tool);
      }}
    />
  ));
}

/**
The topics of the role, each one opening on its head.
*/
function RoleTopics({
  view,
  scale,
  control,
}: {
  readonly view: RoleView;
  readonly scale: readonly DictionaryRow[];
  readonly control: ScreenActions;
}): JSX.Element {
  const names = scaleNames(scale);
  return (
    <div className="rl-tps">
      {view.topics.map((topic) => (
        <TopicBlock key={topic.id} view={view} topic={topic} names={names} control={control} />
      ))}
    </div>
  );
}

/**
One role: its topics with the needed mark of every skill, renaming and deletion.
*/
export function RoleScreen({ view, scale, nav, viewerId }: RoleScreenProperties): JSX.Element {
  const control = useScreenActions(viewerId);
  const [tool, setTool] = useState<Tool>("none");
  const close = (): void => {
    setTool("none");
  };
  return (
    <>
      <Band nav={nav} crumbs={[]} title={view.name} />
      <main id="main-content" className="wrap ad-page">
        <div className="ask-place">
          <PageHead crumbs={[]} back={{ href: "/admin/roles", label: "Все роли" }}>
            <RoleTools tool={tool} isBusy={control.busy} onPick={setTool} />
          </PageHead>
          {tool === "delete" && <RoleDeleteAsk view={view} control={control} onDone={close} />}
        </div>
        <Problem text={control.problem} />
        {tool === "rename" && <RoleRename view={view} control={control} onDone={close} />}
        <Minimum key={view.id} view={view} control={control} />
        <p className="sub">
          {scoreNote(view)} Вместе они дают 1000 баллов: поменяйте баллы одного, и остальные
          пересчитаются. Человек получает баллы навыка × его оценка ÷ 3. Правки на этой странице
          действуют со следующей оценки.
        </p>
        <RoleTopics view={view} scale={scale} control={control} />
      </main>
    </>
  );
}

function Minimum({ view, control }: Pick<ControlProperties, "view" | "control">): JSX.Element {
  const [minimum, setMinimum] = useState(String(view.minimum));
  const save = (): void => {
    void control.didAct((api) => api.setRoleMinimum.mutate({ roleId: view.id, minimum }));
  };
  return (
    <div>
      <div className="rl-set rl-min">
        <NameField
          title="Минимум соответствия, %"
          name={minimum}
          isBusy={control.busy}
          onName={setMinimum}
        />
        <button
          type="button"
          className="btn p"
          disabled={control.busy || minimum === String(view.minimum)}
          onClick={save}
        >
          Сохранить минимум
        </button>
      </div>
      <p className="sub">Целое число от 0 до 100.</p>
    </div>
  );
}
