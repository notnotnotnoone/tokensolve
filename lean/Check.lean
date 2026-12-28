/-
Reads the compiled proof and reports what it really proves, as JSON.
Run as: lean --run Check.lean verdict.json Dive.piece1 Dive.piece2 ...

Extensions are never loaded, so nothing in the proof file can change how it is read.
Axioms are traced by hand: Lean's own list is stored in the compiled file, where a proof could fake it.
-/
import Lean
open Lean

def allowed : List Name := [``propext, ``Classical.choice, ``Quot.sound]

/-- Every axiom a constant rests on, however far down. -/
partial def axiomsOf (env : Environment) (start : Name) : List Name := Id.run do
  let mut seen : Std.HashSet Name := {}
  let mut todo : Array Name := #[start]
  let mut found : List Name := []
  while h : todo.size > 0 do
    let name := todo[todo.size - 1]
    todo := todo.pop
    if seen.contains name then continue
    seen := seen.insert name
    let some info := env.constants.find? name | found := name :: found; continue
    if info matches .axiomInfo _ then found := name :: found
    todo := todo ++ info.type.getUsedConstants
    if let some value := info.value? (allowOpaque := true) then todo := todo ++ value.getUsedConstants
    if let .inductInfo i := info then todo := todo ++ i.ctors.toArray
  return found

/-- Why this name doesn't count as proved, or nothing if it does. -/
def refusal (env : Environment) (name : Name) (goal : Option Expr) : Option String := Id.run do
  let some info := env.constants.find? name | return some s!"{name} isn't in the proof"
  let .thmInfo thm := info | return some s!"{name} isn't a theorem"
  if let some goal := goal then
    if thm.type != goal then return some s!"{name} doesn't prove the locked statement"
  let extra := (axiomsOf env name).filter (!allowed.contains ·)
  if extra.contains ``sorryAx then return some s!"{name} still has a gap (sorry)"
  if extra.isEmpty then return none
  return some s!"{name} rests on added assumptions: {extra}"

def verdict (why : Option String) : Json :=
  match why with
  | none => Json.mkObj [("ok", true)]
  | some why => Json.mkObj [("ok", false), ("kind", "rejected"), ("why", why)]

unsafe def main (args : List String) : IO UInt32 := do
  let out :: pieces := args | throw <| IO.userError "Needs an output file"
  initSearchPath (← findSysroot)
  let env ← importModules #[{ module := `Statement }, { module := `Proof }] {} (loadExts := false)
  let main := refusal env `Dive.main (some (mkConst `Dive.Target))
  let rows := pieces.map fun p => (p, verdict (refusal env p.toName none))
  IO.FS.writeFile out (Json.mkObj [("main", verdict main), ("pieces", Json.mkObj rows)]).compress
  return 0
