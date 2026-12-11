import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { mensagemErro } from "@/lib/erros";
import { CARGO_LABEL, SITUACAO_LABEL, type Cargo, type Pessoa, type SituacaoPessoa, type TipoHierarquia } from "@/lib/dominio";
import { useSessao } from "@/core/auth/AuthProvider";
import { useRecarregarOrg } from "@/core/data/org";
import { cargosAtribuiveis } from "@/core/permissoes";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Campo } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Cargo, situação, líder direto e coordenador de uma pessoa (coordenação em diante).
 * A RLS (pode_gerir_pessoa) é quem decide; aqui só montamos o formulário.
 */
export function EditarPosicao({
  pessoa,
  pessoas,
  liderAtual,
  coordenadorAtual,
  fechar,
}: {
  pessoa: Pessoa;
  pessoas: Pessoa[];
  liderAtual: string;
  coordenadorAtual: string;
  fechar: () => void;
}) {
  const { ctx } = useSessao();
  const recarregar = useRecarregarOrg();
  const opcoesCargo = cargosAtribuiveis(ctx.cargo, ctx.adminSistema);
  const cargoTravado = !opcoesCargo.includes(pessoa.cargo) || pessoa.id === ctx.pessoaId;
  const [cargo, setCargo] = useState<Cargo>(pessoa.cargo);
  const [situacao, setSituacao] = useState<SituacaoPessoa>(pessoa.situacao);
  const [lider, setLider] = useState(liderAtual);
  const [coord, setCoord] = useState(coordenadorAtual);
  const [salvando, setSalvando] = useState(false);
  const candidatos = pessoas
    .filter((s) => s.id !== pessoa.id && s.situacao !== "desligado")
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  async function definirSuperior(tipo: TipoHierarquia, superiorId: string) {
    const { error } = superiorId
      ? await supabase.from("hierarquia").upsert({ pessoa_id: pessoa.id, tipo, superior_id: superiorId }, { onConflict: "pessoa_id,tipo" })
      : await supabase.from("hierarquia").delete().eq("pessoa_id", pessoa.id).eq("tipo", tipo);
    if (error) throw error;
  }

  async function salvar(e: FormEvent) {
    e.preventDefault();
    setSalvando(true);
    try {
      if (cargo !== pessoa.cargo || situacao !== pessoa.situacao) {
        const { error, count } = await supabase.from("pessoas").update({ cargo, situacao }, { count: "exact" }).eq("id", pessoa.id);
        if (error) throw error;
        if (count === 0) throw new Error("Você não tem permissão para alterar esta pessoa.");
      }
      if (lider !== liderAtual) await definirSuperior("lider_direto", lider);
      if (coord !== coordenadorAtual) await definirSuperior("coordenador", coord);
      toast.success("Alterações salvas.");
      await recarregar();
      fechar();
    } catch (erro) {
      toast.error(mensagemErro(erro));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && fechar()}>
      <DialogContent largura="max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Cargo e hierarquia · {pessoa.nome}</DialogTitle>
          <DialogDescription>Define onde a pessoa aparece no organograma.</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo id="pos-cargo" rotulo="Cargo">
              <NativeSelect id="pos-cargo" value={cargo} disabled={cargoTravado} onChange={(e) => setCargo(e.target.value as Cargo)}>
                {(cargoTravado ? [pessoa.cargo] : opcoesCargo).map((c) => (
                  <option key={c} value={c}>
                    {CARGO_LABEL[c]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="pos-situacao" rotulo="Situação">
              <NativeSelect
                id="pos-situacao"
                value={situacao}
                disabled={pessoa.id === ctx.pessoaId}
                onChange={(e) => setSituacao(e.target.value as SituacaoPessoa)}
              >
                {(Object.keys(SITUACAO_LABEL) as SituacaoPessoa[]).map((s) => (
                  <option key={s} value={s}>
                    {SITUACAO_LABEL[s]}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="pos-lider" rotulo="Líder direto">
              <NativeSelect id="pos-lider" value={lider} onChange={(e) => setLider(e.target.value)}>
                <option value="">—</option>
                {candidatos.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </NativeSelect>
            </Campo>
            <Campo id="pos-coord" rotulo="Coordenador">
              <NativeSelect id="pos-coord" value={coord} onChange={(e) => setCoord(e.target.value)}>
                <option value="">—</option>
                {candidatos
                  .filter((s) => s.cargo !== "membro")
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
              </NativeSelect>
            </Campo>
          </div>
          <p className="text-xs text-muted-foreground">
            No organograma a pessoa fica abaixo do líder direto; sem líder direto, abaixo do coordenador. As equipes de cada
            pessoa ficam em{" "}
            <Link to="/admin/equipes" className="font-semibold text-primary hover:underline">
              Administração → Equipes
            </Link>
            .
          </p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvando}>
              {salvando ? <Loader2 className="animate-spin" /> : null} Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
