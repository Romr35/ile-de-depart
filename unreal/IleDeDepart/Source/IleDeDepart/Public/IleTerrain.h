// ============================================================
//  Dessin de l'île (portage de js/terrain.js) : sol en relief aux
//  couleurs des cases, eau, objets (arbres, rochers, filons...) en
//  instances, et murs invisibles autour des cases solides (eau, montagne).
//  Repère : case (x, y) du jeu JS -> X = x * CaseCm, Y = y * CaseCm, Z = hauteur * CaseCm.
// ============================================================
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "IleMonde.h"
#include "IleTerrain.generated.h"

class UProceduralMeshComponent;
class UStaticMeshComponent;
class UInstancedStaticMeshComponent;

UCLASS()
class ILEDEDEPART_API AIleTerrain : public AActor
{
	GENERATED_BODY()

public:
	AIleTerrain();

	// Construit tout à partir du monde (appelé par AIleModeJeu)
	void Construire(TSharedPtr<FIleMonde> InMonde);

	// Case -> position Unreal (au sol, au centre de la case)
	FVector PositionCase(int32 X, int32 Y) const;
	// Position Unreal -> hauteur du sol (cm)
	float SolEn(const FVector& P) const;

	// Cache l'objet d'une case récoltée
	void CacherObjet(int32 X, int32 Y);
	// Petit tremblement quand on frappe un objet
	void SecouerObjet(int32 X, int32 Y);

	virtual void Tick(float DeltaSeconds) override;

	TSharedPtr<FIleMonde> Monde;

protected:
	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UProceduralMeshComponent> Sol;

	UPROPERTY(VisibleAnywhere)
	TObjectPtr<UStaticMeshComponent> Eau;

	// Une liste d'instances par type d'objet (index = EObjet)
	UPROPERTY()
	TArray<TObjectPtr<UInstancedStaticMeshComponent>> Instances;

private:
	void ConstruireSol();
	void ConstruireMurs();
	void ConstruireEau();
	void ConstruireObjets();
	FTransform PoseObjet(int32 I, float Decalage) const;

	TArray<int32> InstanceDeCase;    // case -> numéro d'instance (-1 = aucune)
	TArray<int32> ObstacleDeCase;    // case -> numéro de son cylindre de collision (-1 = aucun)
	TArray<uint8> TypeDeCase;        // case -> type d'objet dessiné (0 = rien)
	int32 CaseSecouee = -1;
	float Secousse = 0.f;
};
