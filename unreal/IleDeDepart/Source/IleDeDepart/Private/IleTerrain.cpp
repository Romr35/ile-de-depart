#include "IleTerrain.h"
#include "IleDeDepart.h"
#include "IleModeles.h"
#include "ProceduralMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Materials/MaterialInterface.h"

using namespace IleConst;

namespace
{
	// Matériau qui affiche les couleurs des sommets (remplaçant si M_Sol n'est pas encore créé)
	UMaterialInterface* MateriauSol()
	{
		if (UMaterialInterface* M = IleModeles::Materiau(TEXT("M_Sol"))) return M;
		return LoadObject<UMaterialInterface>(nullptr, TEXT("/Engine/EngineDebugMaterials/VertexColorMaterial.VertexColorMaterial"));
	}

	constexpr float Pi2 = 2.f * PI;
}

AIleTerrain::AIleTerrain()
{
	PrimaryActorTick.bCanEverTick = true;

	Sol = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Sol"));
	Sol->bUseAsyncCooking = true;
	RootComponent = Sol;

	Eau = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Eau"));
	Eau->SetupAttachment(Sol);
	Eau->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Eau->SetCastShadow(false);
}

void AIleTerrain::Construire(TSharedPtr<FIleMonde> InMonde)
{
	Monde = InMonde;
	ConstruireSol();
	ConstruireMurs();
	ConstruireEau();
	ConstruireObjets();
	UE_LOG(LogIle, Log, TEXT("Île construite : %d x %d cases"), Monde->W, Monde->H);
}

FVector AIleTerrain::PositionCase(int32 X, int32 Y) const
{
	const float U = X + 0.5f, V = Y + 0.5f;
	return FVector(U * CaseCm, V * CaseCm, Monde->HauteurEn(U, V) * CaseCm);
}

float AIleTerrain::SolEn(const FVector& P) const
{
	return Monde->HauteurEn(P.X / CaseCm, P.Y / CaseCm) * CaseCm;
}

// ---------- Sol : un sommet par coin de case, 2 triangles par case ----------
void AIleTerrain::ConstruireSol()
{
	const FIleMonde& M = *Monde;
	const int32 W1 = M.W + 1, H1 = M.H + 1;
	TArray<FVector> Sommets;
	TArray<FVector> Normales;
	TArray<FVector2D> Uv;
	TArray<FLinearColor> Couleurs;
	TArray<int32> Triangles;
	Sommets.Reserve(W1 * H1);
	Normales.Reserve(W1 * H1);
	Uv.Reserve(W1 * H1);
	Couleurs.Reserve(W1 * H1);
	Triangles.Reserve(M.W * M.H * 6);

	auto Coin = [&](int32 Cx, int32 Cy)
	{
		return M.Coins[FMath::Clamp(Cy, 0, M.H) * W1 + FMath::Clamp(Cx, 0, M.W)];
	};
	// Couleur d'une case (js/terrain.js : variation par case, sommets couverts de cendres)
	auto CouleurCase = [&](int32 X, int32 Y)
	{
		const int32 I = M.Idx(X, Y);
		const ETuile T = static_cast<ETuile>(M.Tuiles[I]);
		FColor C = InfoTuile(T).Couleur;
		if (T == ETuile::Montagne && M.HauteurCase(I) > 8) C = FColor(172, 166, 158);
		const float S = 0.9f + M.Detail[I] * 0.2f;
		return FLinearColor(FColor(
			static_cast<uint8>(FMath::Min(255.f, C.R * S)),
			static_cast<uint8>(FMath::Min(255.f, C.G * S)),
			static_cast<uint8>(FMath::Min(255.f, C.B * S))));
	};

	for (int32 Cy = 0; Cy <= M.H; Cy++)
	{
		for (int32 Cx = 0; Cx <= M.W; Cx++)
		{
			const float H = Coin(Cx, Cy);
			Sommets.Add(FVector(Cx * CaseCm, Cy * CaseCm, H * CaseCm));
			const float Dx = (Coin(Cx + 1, Cy) - Coin(Cx - 1, Cy)) * 0.5f;
			const float Dy = (Coin(Cx, Cy + 1) - Coin(Cx, Cy - 1)) * 0.5f;
			Normales.Add(FVector(-Dx, -Dy, 1.f).GetSafeNormal());
			Uv.Add(FVector2D(Cx, Cy));
			// Moyenne des cases qui touchent ce coin
			FLinearColor Somme(0, 0, 0, 0);
			int32 N = 0;
			for (int32 Y = Cy - 1; Y <= Cy; Y++)
				for (int32 X = Cx - 1; X <= Cx; X++)
					if (M.DansCarte(X, Y)) { Somme += CouleurCase(X, Y); N++; }
			Couleurs.Add(N ? Somme / N : FLinearColor::Black);
		}
	}
	// Même découpage que FIleMonde::HauteurEn ; ordre des sommets : face vers le haut dans Unreal
	for (int32 Y = 0; Y < M.H; Y++)
	{
		for (int32 X = 0; X < M.W; X++)
		{
			const int32 A = Y * W1 + X, B = A + 1, C = A + W1, D = C + 1;
			Triangles.Append({ A, C, B, B, C, D });
		}
	}
	Sol->CreateMeshSection_LinearColor(0, Sommets, Triangles, Normales, Uv, Couleurs, TArray<FProcMeshTangent>(), true);
	Sol->SetMaterial(0, MateriauSol());
}

// ---------- Murs invisibles : on ne marche ni dans l'eau ni sur les montagnes ----------
void AIleTerrain::ConstruireMurs()
{
	const FIleMonde& M = *Monde;
	TArray<FVector> Sommets;
	TArray<int32> Triangles;
	auto Mur = [&](const FVector2D& P0, const FVector2D& P1)
	{
		const float H0 = M.HauteurEn(P0.X, P0.Y), H1 = M.HauteurEn(P1.X, P1.Y);
		const float Bas = (FMath::Min(H0, H1) - 1.f) * CaseCm, Haut = (FMath::Max(H0, H1) + 3.f) * CaseCm;
		const int32 B = Sommets.Num();
		Sommets.Add(FVector(P0.X * CaseCm, P0.Y * CaseCm, Bas));
		Sommets.Add(FVector(P1.X * CaseCm, P1.Y * CaseCm, Bas));
		Sommets.Add(FVector(P1.X * CaseCm, P1.Y * CaseCm, Haut));
		Sommets.Add(FVector(P0.X * CaseCm, P0.Y * CaseCm, Haut));
		// Les deux faces (la collision de certains moteurs ne voit qu'un côté)
		Triangles.Append({ B, B + 1, B + 2, B, B + 2, B + 3, B, B + 2, B + 1, B, B + 3, B + 2 });
	};
	for (int32 Y = -1; Y <= M.H; Y++)
	{
		for (int32 X = -1; X <= M.W; X++)
		{
			if (!M.EstSolide(X, Y)) continue;
			if (!M.EstSolide(X + 1, Y)) Mur(FVector2D(X + 1, Y), FVector2D(X + 1, Y + 1));
			if (!M.EstSolide(X - 1, Y)) Mur(FVector2D(X, Y), FVector2D(X, Y + 1));
			if (!M.EstSolide(X, Y + 1)) Mur(FVector2D(X, Y + 1), FVector2D(X + 1, Y + 1));
			if (!M.EstSolide(X, Y - 1)) Mur(FVector2D(X, Y), FVector2D(X + 1, Y));
		}
	}
	Sol->CreateMeshSection_LinearColor(1, Sommets, Triangles, TArray<FVector>(), TArray<FVector2D>(),
		TArray<FLinearColor>(), TArray<FProcMeshTangent>(), true);
	Sol->SetMeshSectionVisible(1, false);
}

// ---------- Eau toxique (plan à la hauteur 0, comme le jeu JS) ----------
void AIleTerrain::ConstruireEau()
{
	const FIleMonde& M = *Monde;
	Eau->SetStaticMesh(IleModeles::Plan());   // 100 x 100 cm
	Eau->SetRelativeLocation(FVector(M.W * 0.5f * CaseCm, M.H * 0.5f * CaseCm, 0.f));
	Eau->SetRelativeScale3D(FVector((M.W + 160) * CaseCm / 100.f, (M.H + 160) * CaseCm / 100.f, 1.f));
	if (UMaterialInterface* Mat = IleModeles::Materiau(TEXT("M_Eau"))) Eau->SetMaterial(0, Mat);
}

// ---------- Objets : arbres, rochers, filons... (une liste d'instances par type) ----------
FTransform AIleTerrain::PoseObjet(int32 I, float Decalage) const
{
	const FIleMonde& M = *Monde;
	const int32 X = I % M.W, Y = I / M.W;
	const EObjet O = static_cast<EObjet>(M.Objets[I]);
	const float R = M.Detail[I];
	float Lacet = R * Pi2, Tangage = 0, Roulis = 0;
	FVector Ech(1, 1, 1);   // (largeur, profondeur, hauteur)
	auto Uni = [&](float S, float Haut = 1.f) { Ech = FVector(S, S, S * Haut); };
	switch (O)
	{
	case EObjet::Arbre: Uni(0.8f + R * 0.5f); Tangage = (R - 0.5f) * 0.15f; Roulis = (R - 0.5f) * 0.2f; break;
	case EObjet::Debris: Ech = FVector(1 + R * 0.4f, 1 + R * 0.3f, 0.7f + R * 0.3f); break;
	case EObjet::Epave: Lacet = (R > 0.5f ? PI : 0) + (R - 0.5f) * 0.4f; Tangage = (R - 0.5f) * 0.1f; break;
	case EObjet::Ruine:
	{
		const bool bVertical = (M.Objet(X, Y - 1) == EObjet::Ruine || M.Objet(X, Y + 1) == EObjet::Ruine)
			&& !(M.Objet(X - 1, Y) == EObjet::Ruine || M.Objet(X + 1, Y) == EObjet::Ruine);
		Lacet = bVertical ? PI / 2 : 0;
		Roulis = (R - 0.5f) * 0.08f;
		Ech = FVector(1, 1, 0.45f + R * 1.1f);   // hauteurs variées : murs effondrés
		break;
	}
	case EObjet::Rocher: Ech = FVector(1 + R * 0.3f, 1 + R * 0.2f, 0.75f + R * 0.35f); break;
	case EObjet::Fer: case EObjet::Argent: case EObjet::Or: case EObjet::Cuivre:
		Ech = FVector(1 + R * 0.2f, 1 + R * 0.2f, 0.9f + R * 0.3f); break;
	case EObjet::Buisson: Uni(0.85f + R * 0.35f, 0.8f + R * 0.3f); break;
	case EObjet::CoffreFort: Lacet = FMath::FloorToFloat(R * 4) * (PI / 2) + (R - 0.5f) * 0.4f; break;
	case EObjet::Sapin: Uni(0.85f + R * 0.45f, 0.9f + R * 0.25f); break;
	case EObjet::Voiture: Lacet = (R > 0.5f ? PI : 0) + (R - 0.5f) * 0.3f; break;
	case EObjet::Barricade: Lacet = (R - 0.5f) * 0.3f; break;
	case EObjet::Benne: Lacet = (R > 0.5f ? PI : 0) + (R - 0.5f) * 0.2f; break;
	case EObjet::GrosRocher: Ech = FVector(1 + R * 0.2f, 1 + R * 0.15f, 0.85f + R * 0.3f); break;
	case EObjet::Roseaux: Uni(0.8f + R * 0.4f); break;
	case EObjet::Tronc: Lacet = (R > 0.5f ? PI : 0) + (R - 0.5f) * 0.4f; break;
	default: break;
	}
	const float U = X + 0.5f + Decalage, V = Y + 0.5f;
	const FVector Pos(U * CaseCm, V * CaseCm, M.HauteurEn(U, V) * CaseCm);
	const FRotator Rot(FMath::RadiansToDegrees(Tangage), -FMath::RadiansToDegrees(Lacet), FMath::RadiansToDegrees(Roulis));
	return FTransform(Rot, Pos, Ech * IleModeles::Echelle);
}

void AIleTerrain::ConstruireObjets()
{
	const FIleMonde& M = *Monde;
	const int32 NbTypes = static_cast<int32>(EObjet::Nombre);
	Instances.SetNum(NbTypes + 1);   // dernière liste : les obstacles (cylindres invisibles)
	InstanceDeCase.Init(-1, M.W * M.H);
	ObstacleDeCase.Init(-1, M.W * M.H);
	TypeDeCase.Init(0, M.W * M.H);

	UInstancedStaticMeshComponent* Obstacles = NewObject<UInstancedStaticMeshComponent>(this, TEXT("Obstacles"));
	Obstacles->SetupAttachment(Sol);
	Obstacles->SetStaticMesh(IleModeles::Cylindre());   // 100 cm de diamètre, 100 cm de haut
	Obstacles->SetHiddenInGame(true);
	Obstacles->SetCastShadow(false);
	Obstacles->SetCollisionProfileName(TEXT("BlockAll"));
	Obstacles->RegisterComponent();
	Instances[NbTypes] = Obstacles;

	for (int32 T = 1; T < NbTypes; T++)
	{
		const FInfoObjet& Info = InfoObjet(static_cast<EObjet>(T));
		UInstancedStaticMeshComponent* Ism = NewObject<UInstancedStaticMeshComponent>(this, *FString::Printf(TEXT("Objets_%s"), Info.Modele));
		Ism->SetupAttachment(Sol);
		UStaticMesh* Mesh = IleModeles::Statique(Info.Modele);
		if (!Mesh) UE_LOG(LogIle, Warning, TEXT("Modèle %s pas encore importé : cube à la place"), Info.Modele);
		Ism->SetStaticMesh(Mesh ? Mesh : IleModeles::Cube());
		Ism->SetCollisionEnabled(ECollisionEnabled::NoCollision);   // les collisions sont dans Obstacles
		Ism->RegisterComponent();
		Instances[T] = Ism;
	}

	for (int32 I = 0; I < M.Objets.Num(); I++)
	{
		const EObjet O = static_cast<EObjet>(M.Objets[I]);
		if (O == EObjet::Aucun) continue;
		FTransform Tr = PoseObjet(I, 0.f);
		UInstancedStaticMeshComponent* Ism = Instances[static_cast<int32>(O)];
		if (Ism->GetStaticMesh() == IleModeles::Cube())   // remplaçant : un bloc de la taille de l'objet
		{
			const float L = FMath::Max(InfoObjet(O).Rayon, 0.15f) * 2.f * CaseCm / 100.f;
			Tr.SetScale3D(FVector(L, L, CaseCm / 100.f));
			Tr.AddToTranslation(FVector(0, 0, CaseCm * 0.5f));
		}
		InstanceDeCase[I] = Ism->AddInstance(Tr, true);
		TypeDeCase[I] = static_cast<uint8>(O);

		const float Rayon = InfoObjet(O).Rayon;
		if (Rayon > 0)
		{
			const FVector P = Tr.GetLocation();
			const float D = Rayon * 2.f * CaseCm / 100.f;
			ObstacleDeCase[I] = Obstacles->AddInstance(FTransform(FRotator::ZeroRotator, FVector(P.X, P.Y, M.HauteurEn(P.X / CaseCm, P.Y / CaseCm) * CaseCm + CaseCm),
				FVector(D, D, 2.f * CaseCm / 100.f)), true);
		}
	}
}

void AIleTerrain::CacherObjet(int32 X, int32 Y)
{
	const int32 I = Monde->Idx(X, Y);
	const FTransform Cache(FRotator::ZeroRotator, FVector(0, 0, -100000.f), FVector(0.001f));
	// Le type vient de TypeDeCase : la case est peut-être déjà vidée dans le monde
	const int32 T = TypeDeCase[I];
	if (T > 0 && InstanceDeCase[I] >= 0)
		Instances[T]->UpdateInstanceTransform(InstanceDeCase[I], Cache, true, true, true);
	if (ObstacleDeCase[I] >= 0)
		Instances.Last()->UpdateInstanceTransform(ObstacleDeCase[I], Cache, true, true, true);
	InstanceDeCase[I] = -1;
	ObstacleDeCase[I] = -1;
	TypeDeCase[I] = 0;
	if (CaseSecouee == I) CaseSecouee = -1;
}

void AIleTerrain::SecouerObjet(int32 X, int32 Y)
{
	CaseSecouee = Monde->Idx(X, Y);
	Secousse = 0.25f;
}

void AIleTerrain::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (CaseSecouee < 0 || Secousse <= 0) return;
	Secousse -= DeltaSeconds;
	const int32 I = CaseSecouee;
	const int32 T = TypeDeCase[I];
	if (T == 0 || InstanceDeCase[I] < 0) { CaseSecouee = -1; return; }
	const float Decalage = Secousse > 0 ? FMath::Sin(Secousse * 60.f) * 0.04f : 0.f;
	FTransform Tr = PoseObjet(I, Decalage);
	if (Instances[T]->GetStaticMesh() == IleModeles::Cube())
	{
		const float L = FMath::Max(InfoObjet(static_cast<EObjet>(T)).Rayon, 0.15f) * 2.f * CaseCm / 100.f;
		Tr.SetScale3D(FVector(L, L, CaseCm / 100.f));
		Tr.AddToTranslation(FVector(0, 0, CaseCm * 0.5f));
	}
	Instances[T]->UpdateInstanceTransform(InstanceDeCase[I], Tr, true, true);
}
